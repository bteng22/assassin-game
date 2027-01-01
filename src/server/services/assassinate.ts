import { and, count, eq } from "drizzle-orm";
import { adminEliminate, eliminate, type ChainPlayer } from "@/game/engine";
import { findMyPlayer, isGameAdmin, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { contracts, eliminations, games, players } from "../db/schema";
import { MAX_CONTRACTS, fail, isUuid, lockGame, normalizeContract, type Result } from "./common";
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

/**
 * Admin only, during play. Eliminates a player, for example one who was exposed or who guessed
 * their assassin wrong. Whoever was hunting them takes over their target with a new contract the
 * admin writes, since the old one may be known. Nobody is credited with the hit.
 */
export async function eliminateByAdmin(
  db: Db,
  viewer: Viewer,
  input: {
    gameId: string;
    playerId: string;
    expectedInheritorId: string;
    expectedTargetId: string;
    /** Required unless this leaves one player standing. */
    newContract: string;
  },
): Promise<Result<{ isFinal: boolean }>> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
    if (await findMyPlayer(tx, viewer, game.id)) return fail("admin_cannot_play");
    if (game.status !== "active") return fail("game_not_active");
    if (![input.playerId, input.expectedInheritorId, input.expectedTargetId].every(isUuid)) {
      return fail("not_found");
    }

    const chain: ChainPlayer[] = await tx
      .select({
        id: players.id,
        status: players.status,
        targetId: players.targetPlayerId,
        contractId: players.contractId,
      })
      .from(players)
      .where(eq(players.gameId, game.id));
    const result = adminEliminate(chain, input.playerId, {
      inheritorId: input.expectedInheritorId,
      victimTargetId: input.expectedTargetId,
    });
    if (!result.ok) return fail(result.error);
    const e = result.elimination;

    let newContractId: string | null = null;
    if (!e.isFinal) {
      const description = normalizeContract(input.newContract);
      if (!description) return fail("invalid_contract");
      const [{ total }] = await tx
        .select({ total: count() })
        .from(contracts)
        .where(eq(contracts.gameId, game.id));
      if (total >= MAX_CONTRACTS) return fail("too_many_contracts");
      const [created] = await tx
        .insert(contracts)
        .values({ gameId: game.id, description })
        .returning({ id: contracts.id });
      newContractId = created.id;
    }
    const now = new Date();

    // The victim releases their target before the inheritor takes it, because the database allows
    // each target to be held by only one player.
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
        contractId: newContractId,
        contractReplacedByBoss: !e.isFinal,
        ...(e.isFinal ? { finishRank: 1 } : {}),
      })
      .where(eq(players.id, e.inheritorId));

    const [{ total }] = await tx
      .select({ total: count() })
      .from(eliminations)
      .where(eq(eliminations.gameId, game.id));
    await tx.insert(eliminations).values({
      gameId: game.id,
      sequence: total + 1,
      assassinPlayerId: null,
      eliminatedPlayerId: e.victimId,
      contractId: null,
      eliminatedAt: now,
    });

    if (e.isFinal) {
      await tx
        .update(games)
        .set({ status: "completed", endedAt: now, winnerPlayerId: e.inheritorId, adminClaimTokenHash: null })
        .where(eq(games.id, game.id));
    }

    await assertGameInvariants(tx, game.id);
    return { ok: true, isFinal: e.isFinal };
  });
}
