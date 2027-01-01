import { and, asc, count, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { findMyPlayer, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { contracts, eliminations, games, players } from "../db/schema";
import { isUuid } from "../services/common";

// For players, the only module allowed to read assignments, and only the viewer's own. Admins read
// every assignment through queries/admin.ts.

const target = alias(players, "target");
const assassin = alias(players, "assassin");
const victim = alias(players, "victim");

export type MyGame = {
  game: {
    id: string;
    name: string;
    status: "setup" | "active" | "completed" | "cancelled";
    playerCount: number;
    activePlayerCount: number;
  };
  me: {
    displayName: string;
    status: "active" | "eliminated";
    eliminationCount: number;
    isWinner: boolean;
  };
  /** Present only while the game is active and the viewer holds an assignment. */
  assignment: {
    targetId: string;
    targetName: string;
    contractId: string;
    contract: string;
    /** True when the Boss wrote this contract for the viewer. Inherited contracts are never flagged. */
    updatedByBoss: boolean;
  } | null;
  /** A null assassin means the Boss eliminated the viewer; whoever inherited their target stays secret. */
  eliminatedBy: { assassinName: string | null; eliminatedAt: Date } | null;
  myEliminations: { victimName: string; contract: string; eliminatedAt: Date }[];
};

export async function getMyGame(db: Db, viewer: Viewer, gameId: string): Promise<MyGame | null> {
  if (!isUuid(gameId)) return null;
  const [game] = await db.select().from(games).where(eq(games.id, gameId));
  if (!game || (game.deletedAt && !viewer.isSuperAdmin)) return null;
  const me = await findMyPlayer(db, viewer, game.id);
  if (!me) return null;

  const counts = await db
    .select({ status: players.status, total: count() })
    .from(players)
    .where(eq(players.gameId, game.id))
    .groupBy(players.status);
  const activePlayerCount = counts.find((c) => c.status === "active")?.total ?? 0;
  const playerCount = counts.reduce((sum, c) => sum + c.total, 0);

  let assignment: MyGame["assignment"] = null;
  if (game.status === "active" && me.status === "active" && me.targetPlayerId && me.contractId) {
    const [row] = await db
      .select({ targetName: target.displayName, contract: contracts.description })
      .from(target)
      .innerJoin(contracts, eq(contracts.id, me.contractId))
      .where(and(eq(target.id, me.targetPlayerId), eq(target.gameId, game.id)));
    if (row) {
      assignment = {
        targetId: me.targetPlayerId,
        targetName: row.targetName,
        contractId: me.contractId,
        contract: row.contract,
        updatedByBoss: me.contractReplacedByBoss,
      };
    }
  }

  const [eliminatedBy] = await db
    .select({ assassinName: assassin.displayName, eliminatedAt: eliminations.eliminatedAt })
    .from(eliminations)
    .leftJoin(assassin, eq(assassin.id, eliminations.assassinPlayerId))
    .where(eq(eliminations.eliminatedPlayerId, me.id));

  const myEliminations = await db
    .select({
      victimName: victim.displayName,
      contract: contracts.description,
      eliminatedAt: eliminations.eliminatedAt,
    })
    .from(eliminations)
    .innerJoin(victim, eq(victim.id, eliminations.eliminatedPlayerId))
    .innerJoin(contracts, eq(contracts.id, eliminations.contractId))
    .where(eq(eliminations.assassinPlayerId, me.id))
    .orderBy(asc(eliminations.sequence));

  return {
    game: { id: game.id, name: game.name, status: game.status, playerCount, activePlayerCount },
    me: {
      displayName: me.displayName,
      status: me.status,
      eliminationCount: me.eliminationCount,
      isWinner: game.winnerPlayerId === me.id,
    },
    assignment,
    eliminatedBy: eliminatedBy ?? null,
    myEliminations,
  };
}
