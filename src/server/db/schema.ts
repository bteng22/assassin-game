import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const gameStatus = pgEnum("game_status", ["setup", "active", "completed", "cancelled"]);
export const playerStatus = pgEnum("player_status", ["active", "eliminated"]);

export const browsers = pgTable("browsers", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** SHA-256 of the session cookie value. The raw token is never stored. */
  tokenHash: text("token_hash").notNull().unique(),
  /** SHA-256 of the super admin code at sign-in. Valid only while it matches the current code. */
  superAdminCodeHash: text("super_admin_code_hash"),
  createdAt: createdAt(),
});

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    status: gameStatus("status").notNull().default("setup"),
    inviteCode: text("invite_code").notNull().unique(),
    adminClaimTokenHash: text("admin_claim_token_hash"),
    winnerPlayerId: uuid("winner_player_id").references((): AnyPgColumn => players.id),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    /** Set on completion or cancellation. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("games_winner_only_when_completed", sql`${t.winnerPlayerId} is null or ${t.status} = 'completed'`),
  ],
);

export const gameAdmins = pgTable(
  "game_admins",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id),
    browserId: uuid("browser_id")
      .notNull()
      .references(() => browsers.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.browserId] })],
);

export const contracts = pgTable(
  "contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id),
    description: text("description").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Target of composite foreign keys that keep assignments inside one game.
    unique("contracts_game_id_id").on(t.gameId, t.id),
  ],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id),
    browserId: uuid("browser_id")
      .notNull()
      .references(() => browsers.id),
    displayName: text("display_name").notNull(),
    /** lower(trim(display_name)), for case-insensitive uniqueness. */
    displayNameKey: text("display_name_key").notNull(),
    status: playerStatus("status").notNull().default("active"),
    targetPlayerId: uuid("target_player_id"),
    contractId: uuid("contract_id"),
    /** True while the player holds a contract the Boss wrote for them during play. */
    contractReplacedByBoss: boolean("contract_replaced_by_boss").notNull().default(false),
    eliminationCount: integer("elimination_count").notNull().default(0),
    /** 1 = winner. Set when eliminated or when winning. */
    finishRank: integer("finish_rank"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    eliminatedAt: timestamp("eliminated_at", { withTimezone: true }),
  },
  (t) => [
    unique("players_game_id_id").on(t.gameId, t.id),
    unique("players_one_seat_per_browser").on(t.gameId, t.browserId),
    unique("players_unique_name").on(t.gameId, t.displayNameKey),
    uniqueIndex("players_target_held_once")
      .on(t.targetPlayerId)
      .where(sql`${t.targetPlayerId} is not null`),
    uniqueIndex("players_contract_held_once")
      .on(t.contractId)
      .where(sql`${t.contractId} is not null`),
    check("players_no_self_target", sql`${t.targetPlayerId} <> ${t.id}`),
    check(
      "players_eliminated_have_no_assignment",
      sql`${t.status} = 'active' or (${t.targetPlayerId} is null and ${t.contractId} is null)`,
    ),
    check(
      "players_assignment_complete",
      sql`(${t.targetPlayerId} is null) = (${t.contractId} is null)`,
    ),
    foreignKey({
      name: "players_target_same_game",
      columns: [t.gameId, t.targetPlayerId],
      foreignColumns: [t.gameId, t.id],
    }),
    foreignKey({
      name: "players_contract_same_game",
      columns: [t.gameId, t.contractId],
      foreignColumns: [contracts.gameId, contracts.id],
    }),
    index("players_browser_id").on(t.browserId),
  ],
);

export const eliminations = pgTable(
  "eliminations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id),
    /** 1 to N-1, in commit order. */
    sequence: integer("sequence").notNull(),
    /** Null when the Boss eliminated the player. Nobody is credited, and nobody is named to the victim. */
    assassinPlayerId: uuid("assassin_player_id"),
    eliminatedPlayerId: uuid("eliminated_player_id").notNull(),
    /** The contract the assassin completed. Null exactly when the Boss eliminated the player. */
    contractId: uuid("contract_id"),
    eliminatedAt: timestamp("eliminated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("eliminations_once_per_player").on(t.eliminatedPlayerId),
    unique("eliminations_sequence").on(t.gameId, t.sequence),
    check("eliminations_not_self", sql`${t.assassinPlayerId} <> ${t.eliminatedPlayerId}`),
    check(
      "eliminations_assassin_and_contract_together",
      sql`(${t.assassinPlayerId} is null) = (${t.contractId} is null)`,
    ),
    foreignKey({
      name: "eliminations_assassin_same_game",
      columns: [t.gameId, t.assassinPlayerId],
      foreignColumns: [players.gameId, players.id],
    }),
    foreignKey({
      name: "eliminations_victim_same_game",
      columns: [t.gameId, t.eliminatedPlayerId],
      foreignColumns: [players.gameId, players.id],
    }),
    foreignKey({
      name: "eliminations_contract_same_game",
      columns: [t.gameId, t.contractId],
      foreignColumns: [contracts.gameId, contracts.id],
    }),
  ],
);
