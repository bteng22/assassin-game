import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { findMyPlayer, isGameAdmin, isListedGameAdmin, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { contracts, eliminations, gameAdmins, games, players } from "../db/schema";
import { isUuid } from "../services/common";

// Public queries select explicit columns and never read targets, contracts in play or invite codes.

const winner = alias(players, "winner");
const assassin = alias(players, "assassin");
const victim = alias(players, "victim");

// Columns are qualified by hand: in a single-table select Drizzle omits table names, and a bare
// `id` here would bind to players.id.
const playerCount = sql<number>`(select count(*)::int from ${players} where ${players}.game_id = ${games}.id)`;

export type GameListItem = {
  id: string;
  name: string;
  status: "setup" | "active" | "completed" | "cancelled";
  playerCount: number;
  createdAt: Date;
  endedAt: Date | null;
  winnerName: string | null;
  viewerIsPlayer: boolean;
  viewerIsAdmin: boolean;
};

export async function listHomepageGames(
  db: Db,
  viewer: Viewer,
): Promise<{ active: GameListItem[]; past: GameListItem[] }> {
  const rows = await db
    .select({
      id: games.id,
      name: games.name,
      status: games.status,
      playerCount,
      createdAt: games.createdAt,
      endedAt: games.endedAt,
      winnerName: winner.displayName,
    })
    .from(games)
    .leftJoin(winner, eq(winner.id, games.winnerPlayerId))
    .where(isNull(games.deletedAt))
    .orderBy(desc(games.createdAt));

  const playerGames = new Set<string>();
  const adminGames = new Set<string>();
  if (viewer.browserId) {
    const seats = await db
      .select({ gameId: players.gameId })
      .from(players)
      .where(eq(players.browserId, viewer.browserId));
    seats.forEach((s) => playerGames.add(s.gameId));
    const admins = await db
      .select({ gameId: gameAdmins.gameId })
      .from(gameAdmins)
      .where(eq(gameAdmins.browserId, viewer.browserId));
    admins.forEach((a) => adminGames.add(a.gameId));
  }

  const items: GameListItem[] = rows.map((row) => ({
    ...row,
    viewerIsPlayer: playerGames.has(row.id),
    viewerIsAdmin: viewer.isSuperAdmin || adminGames.has(row.id),
  }));
  const ended = (s: GameListItem["status"]) => s === "completed" || s === "cancelled";
  return {
    active: items.filter((g) => !ended(g.status)),
    past: items
      .filter((g) => ended(g.status))
      .sort((a, b) => (b.endedAt?.getTime() ?? 0) - (a.endedAt?.getTime() ?? 0)),
  };
}

export type PublicGame = {
  id: string;
  name: string;
  status: GameListItem["status"];
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  winnerName: string | null;
  viewerIsPlayer: boolean;
  viewerIsAdmin: boolean;
  roster: { displayName: string; status: "active" | "eliminated" }[];
  /** Completed games only, ordered by survival. */
  leaderboard: { rank: number; displayName: string; eliminations: number; isWinner: boolean }[] | null;
  /** Completed and cancelled games only. A null assassin and contract mean the Boss eliminated the player. */
  history:
    | {
        sequence: number;
        assassinName: string | null;
        victimName: string;
        contract: string | null;
        eliminatedAt: Date;
      }[]
    | null;
};

export async function getPublicGame(db: Db, viewer: Viewer, gameId: string): Promise<PublicGame | null> {
  if (!isUuid(gameId)) return null;
  const [game] = await db
    .select({
      id: games.id,
      name: games.name,
      status: games.status,
      createdAt: games.createdAt,
      startedAt: games.startedAt,
      endedAt: games.endedAt,
      deletedAt: games.deletedAt,
      winnerName: winner.displayName,
    })
    .from(games)
    .leftJoin(winner, eq(winner.id, games.winnerPlayerId))
    .where(eq(games.id, gameId));
  if (!game || (game.deletedAt && !viewer.isSuperAdmin)) return null;

  const playerRows = await db
    .select({
      displayName: players.displayName,
      status: players.status,
      eliminationCount: players.eliminationCount,
      finishRank: players.finishRank,
    })
    .from(players)
    .where(eq(players.gameId, game.id))
    .orderBy(asc(players.joinedAt));

  const ended = game.status === "completed" || game.status === "cancelled";
  const leaderboard =
    game.status === "completed"
      ? [...playerRows]
          .sort((a, b) => (a.finishRank ?? Infinity) - (b.finishRank ?? Infinity))
          .map((p) => ({
            rank: p.finishRank!,
            displayName: p.displayName,
            eliminations: p.eliminationCount,
            isWinner: p.finishRank === 1,
          }))
      : null;

  const history = ended
    ? await db
        .select({
          sequence: eliminations.sequence,
          assassinName: assassin.displayName,
          victimName: victim.displayName,
          contract: contracts.description,
          eliminatedAt: eliminations.eliminatedAt,
        })
        .from(eliminations)
        .leftJoin(assassin, eq(assassin.id, eliminations.assassinPlayerId))
        .innerJoin(victim, eq(victim.id, eliminations.eliminatedPlayerId))
        .leftJoin(contracts, eq(contracts.id, eliminations.contractId))
        .where(eq(eliminations.gameId, game.id))
        .orderBy(asc(eliminations.sequence))
    : null;

  return {
    id: game.id,
    name: game.name,
    status: game.status,
    createdAt: game.createdAt,
    startedAt: game.startedAt,
    endedAt: game.endedAt,
    winnerName: game.winnerName,
    viewerIsPlayer: !!(await findMyPlayer(db, viewer, game.id)),
    viewerIsAdmin: await isGameAdmin(db, viewer, game.id),
    roster: playerRows.map((p) => ({ displayName: p.displayName, status: p.status })),
    leaderboard,
    history,
  };
}

/** For the join page. Resolving an invite code reveals only the game's public details. */
export async function getJoinInfo(
  db: Db,
  viewer: Viewer,
  inviteCode: string,
): Promise<{
  gameId: string;
  name: string;
  status: GameListItem["status"];
  alreadyJoined: boolean;
  /** True for this game's own admins, who can't play in it. The super admin may play, so isn't included. */
  viewerIsAdmin: boolean;
} | null> {
  const [game] = await db
    .select({ id: games.id, name: games.name, status: games.status })
    .from(games)
    .where(and(eq(games.inviteCode, inviteCode), isNull(games.deletedAt)));
  if (!game) return null;
  return {
    gameId: game.id,
    name: game.name,
    status: game.status,
    alreadyJoined: !!(await findMyPlayer(db, viewer, game.id)),
    viewerIsAdmin: await isListedGameAdmin(db, viewer, game.id),
  };
}
