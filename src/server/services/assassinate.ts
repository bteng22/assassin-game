import { and, count, eq } from "drizzle-orm";
import { eliminate, type ChainPlayer } from "@/game/engine";
import { findMyPlayer, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { eliminations, games, players } from "../db/schema";
import { fail, isUuid, lockGame, type Result } from "./common";
import { assertGameInvariants } from "./games";

export type AssassinateResult = Result<{
  /** True when this exact confirmation had already succeeded; nothing changed this time. */
  alreadyApplied: boolean;
  /** True when this elimination ended the game and the assassin won. */
  isFinal: boolean;
}>;

/**
 * Eliminates the viewer's target. The confirmation carries the target and contract the player
 * saw, so a retry returns the original result and an outdated confirmation is rejected as stale.
 */
export async function assassinate(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; expectedTargetId: string; expectedContractId: string },
): Promise<AssassinateResult> {
  if (!isUuid(input.expectedTargetId) || !isUuid(input.expectedContractId)) return fail("stale");

  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    const me = await findMyPlayer(tx, viewer, game.id);
    if (!me) return fail("not_a_player");

    const [previous] = await tx
      .select({ id: eliminations.id })
      .from(eliminations)
      .where(
        and(
          eq(eliminations.gameId, game.id),
          eq(eliminations.assassinPlayerId, me.id),
          eq(eliminations.eliminatedPlayerId, input.expectedTargetId),
          eq(eliminations.contractId, input.expectedContractId),
        ),
      );
    if (previous) {
      return { ok: true, alreadyApplied: true, isFinal: game.winnerPlayerId === me.id };
    }

    if (game.status !== "active") return fail("game_not_active");

    const chain: ChainPlayer[] = await tx
      .select({
        id: players.id,
        status: players.status,
        targetId: players.targetPlayerId,
        contractId: players.contractId,
      })
      .from(players)
      .where(eq(players.gameId, game.id));
    const result = eliminate(chain, me.id, {
      targetId: input.expectedTargetId,
      contractId: input.expectedContractId,
    });
    if (!result.ok) return fail(result.error);
    const e = result.elimination;
    const now = new Date();

    // The victim releases their target and contract before the assassin takes them, because
    // the database allows each target and contract to be held by only one player.
    await tx
      .update(players)
      .set({
        status: "eliminated",
        targetPlayerId: null,
        contractId: null,
        contractReplacedByBoss: false,
        eliminatedAt: now,
        finishRank: e.victimFinishRank,
      })
      .where(eq(players.id, e.victimId));
    await tx
      .update(players)
      .set({
        targetPlayerId: e.newTargetId,
        contractId: e.newContractId,
        // An inherited contract was written for the victim, not for the assassin.
        contractReplacedByBoss: false,
        eliminationCount: me.eliminationCount + 1,
        ...(e.isFinal ? { finishRank: 1 } : {}),
      })
      .where(eq(players.id, me.id));

    const [{ total }] = await tx
      .select({ total: count() })
      .from(eliminations)
      .where(eq(eliminations.gameId, game.id));
    await tx.insert(eliminations).values({
      gameId: game.id,
      sequence: total + 1,
      assassinPlayerId: me.id,
      eliminatedPlayerId: e.victimId,
      contractId: e.completedContractId,
      eliminatedAt: now,
    });

    if (e.isFinal) {
      await tx
        .update(games)
        .set({ status: "completed", endedAt: now, winnerPlayerId: me.id, adminClaimTokenHash: null })
        .where(eq(games.id, game.id));
    }

    await assertGameInvariants(tx, game.id);
    return { ok: true, alreadyApplied: false, isFinal: e.isFinal };
  });
}
