import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { findMyPlayer, isGameAdmin, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { contracts, games, players } from "../db/schema";
import { isUuid } from "../services/common";

// Admins moderate and never play, so during play they see every assignment in order to fix
// unworkable contracts. The contract pool is shown only in setup.

const target = alias(players, "target");

export type AdminAssignment = {
  playerId: string;
  playerName: string;
  targetId: string;
  targetName: string;
  contractId: string;
  contract: string;
};

export type AdminGame = {
  id: string;
  name: string;
  status: "setup" | "active" | "completed" | "cancelled";
  /** Setup only. */
  inviteCode: string | null;
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  deletedAt: Date | null;
  players: { id: string; displayName: string; status: "active" | "eliminated"; joinedAt: Date }[];
  /** Setup only. */
  contracts: { id: string; description: string }[] | null;
  contractCount: number;
  /** Active games only, and never for an admin who also holds a seat from before admins were barred. */
  assignments: AdminAssignment[] | null;
  viewerIsPlayer: boolean;
};

export async function getAdminGame(db: Db, viewer: Viewer, gameId: string): Promise<AdminGame | null> {
  if (!isUuid(gameId)) return null;
  const [game] = await db.select().from(games).where(eq(games.id, gameId));
  if (!game || (game.deletedAt && !viewer.isSuperAdmin)) return null;
  if (!(await isGameAdmin(db, viewer, game.id))) return null;

  const playerRows = await db
    .select({
      id: players.id,
      displayName: players.displayName,
      status: players.status,
      joinedAt: players.joinedAt,
    })
    .from(players)
    .where(eq(players.gameId, game.id))
    .orderBy(asc(players.joinedAt));
  const contractRows = await db
    .select({ id: contracts.id, description: contracts.description })
    .from(contracts)
    .where(eq(contracts.gameId, game.id))
    .orderBy(asc(contracts.createdAt), asc(contracts.id));

  const inSetup = game.status === "setup";
  const viewerIsPlayer = !!(await findMyPlayer(db, viewer, game.id));
  const assignments =
    game.status === "active" && !viewerIsPlayer
      ? await db
          .select({
            playerId: players.id,
            playerName: players.displayName,
            targetId: target.id,
            targetName: target.displayName,
            contractId: contracts.id,
            contract: contracts.description,
          })
          .from(players)
          .innerJoin(target, and(eq(target.id, players.targetPlayerId), eq(target.gameId, game.id)))
          .innerJoin(contracts, and(eq(contracts.id, players.contractId), eq(contracts.gameId, game.id)))
          .where(and(eq(players.gameId, game.id), eq(players.status, "active")))
          .orderBy(asc(players.joinedAt))
      : null;

  return {
    id: game.id,
    name: game.name,
    status: game.status,
    inviteCode: inSetup ? game.inviteCode : null,
    createdAt: game.createdAt,
    startedAt: game.startedAt,
    endedAt: game.endedAt,
    deletedAt: game.deletedAt,
    players: playerRows,
    contracts: inSetup ? contractRows : null,
    contractCount: contractRows.length,
    assignments,
    viewerIsPlayer,
  };
}

export type SuperAdminGameListItem = {
  id: string;
  name: string;
  status: AdminGame["status"];
  playerCount: number;
  createdAt: Date;
  deletedAt: Date | null;
};

/** Every game, including deleted ones. Super admin only. */
export async function listAllGames(db: Db, viewer: Viewer): Promise<SuperAdminGameListItem[] | null> {
  if (!viewer.isSuperAdmin) return null;
  return db
    .select({
      id: games.id,
      name: games.name,
      status: games.status,
      // Columns are qualified by hand: in a single-table select Drizzle omits table names, and a bare
      // `id` here would bind to players.id.
      playerCount: sql<number>`(select count(*)::int from ${players} where ${players}.game_id = ${games}.id)`,
      createdAt: games.createdAt,
      deletedAt: games.deletedAt,
    })
    .from(games)
    .orderBy(desc(games.createdAt));
}
