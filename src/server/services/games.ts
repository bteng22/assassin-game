import { randomInt } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { assertInvariants, createAssignments, type ChainPlayer } from "@/game/engine";
import { findMyPlayer, isGameAdmin, randomToken, sha256, hashesEqual, type Viewer } from "../auth";
import type { Db, Tx } from "../db/client";
import { contracts, gameAdmins, games, players } from "../db/schema";
import {
  DEFAULT_GAME_NAME,
  MAX_GAME_NAME,
  fail,
  lockGame,
  type LockedGame,
  type Result,
} from "./common";

export async function createGame(
  db: Db,
  viewer: Viewer,
  input: { name: string },
): Promise<Result<{ gameId: string }>> {
  if (!viewer.browserId) return fail("no_session");
  const name = input.name.trim() || DEFAULT_GAME_NAME;
  if (name.length > MAX_GAME_NAME) return fail("invalid_name");
  const browserId = viewer.browserId;

  return db.transaction(async (tx) => {
    const [game] = await tx
      .insert(games)
      .values({ name, inviteCode: randomToken(16) })
      .returning({ id: games.id });
    await tx.insert(gameAdmins).values({ gameId: game.id, browserId });
    return { ok: true, gameId: game.id };
  });
}

export async function startGame(db: Db, viewer: Viewer, input: { gameId: string }): Promise<Result> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
    if (game.status !== "setup") return fail("game_not_in_setup");

    const playerRows = await tx
      .select({ id: players.id })
      .from(players)
      .where(eq(players.gameId, game.id))
      .orderBy(asc(players.joinedAt));
    const contractRows = await tx
      .select({ id: contracts.id })
      .from(contracts)
      .where(eq(contracts.gameId, game.id));

    const result = createAssignments(
      playerRows.map((p) => p.id),
      contractRows.map((c) => c.id),
      (max) => randomInt(max),
    );
    if (!result.ok) {
      if (result.error === "not_enough_contracts") return fail("not_enough_contracts");
      if (result.error === "too_many_players") return fail("game_full");
      if (result.error === "too_few_players") return fail("too_few_players");
      throw new Error(`Unexpected assignment error: ${result.error}`);
    }

    for (const [playerId, assignment] of result.assignments) {
      await tx
        .update(players)
        .set({ targetPlayerId: assignment.targetId, contractId: assignment.contractId })
        .where(eq(players.id, playerId));
    }
    await tx
      .update(games)
      .set({ status: "active", startedAt: new Date() })
      .where(eq(games.id, game.id));

    await assertGameInvariants(tx, game.id);
    return { ok: true };
  });
}

/** "End Game" and "Cancel" are the same action: the game ends with no winner. */
export async function cancelGame(db: Db, viewer: Viewer, input: { gameId: string }): Promise<Result> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
    if (game.status === "completed" || game.status === "cancelled") return fail("game_already_ended");
    await cancelLockedGame(tx, game);
    return { ok: true };
  });
}

async function cancelLockedGame(tx: Tx, game: LockedGame): Promise<void> {
  // Clearing unfinished assignments guarantees they can never be revealed later.
  await tx
    .update(players)
    .set({ targetPlayerId: null, contractId: null, contractReplacedByBoss: false })
    .where(eq(players.gameId, game.id));
  await tx
    .update(games)
    .set({ status: "cancelled", endedAt: new Date(), adminClaimTokenHash: null })
    .where(eq(games.id, game.id));
}

/** Super admin only. Hides the game but keeps its data. A game still in progress is cancelled. */
export async function deleteGame(db: Db, viewer: Viewer, input: { gameId: string }): Promise<Result> {
  if (!viewer.isSuperAdmin) return fail("forbidden");
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (game.deletedAt) return { ok: true };
    if (game.status === "setup" || game.status === "active") await cancelLockedGame(tx, game);
    await tx.update(games).set({ deletedAt: new Date() }).where(eq(games.id, game.id));
    return { ok: true };
  });
}

/**
 * Super admin only. Returns a one-time token for the link /g/{gameId}/claim-admin?token=...
 * Generating a new link invalidates the previous unused one.
 */
export async function createAdminClaimLink(
  db: Db,
  viewer: Viewer,
  input: { gameId: string },
): Promise<Result<{ token: string }>> {
  if (!viewer.isSuperAdmin) return fail("forbidden");
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game || game.deletedAt) return fail("not_found");
    if (game.status !== "setup" && game.status !== "active") return fail("game_already_ended");
    const token = randomToken();
    await tx.update(games).set({ adminClaimTokenHash: sha256(token) }).where(eq(games.id, game.id));
    return { ok: true, token };
  });
}

export async function claimAdmin(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; token: string },
): Promise<Result> {
  if (!viewer.browserId) return fail("no_session");
  const browserId = viewer.browserId;
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (game.status !== "setup" && game.status !== "active") return fail("game_already_ended");
    if (!game.adminClaimTokenHash || !hashesEqual(game.adminClaimTokenHash, sha256(input.token))) {
      return fail("invalid_token");
    }
    // Checked after the token, so a player can't use this to learn whether a link is still valid.
    if (await findMyPlayer(tx, viewer, game.id)) return fail("admin_cannot_play");
    await tx.insert(gameAdmins).values({ gameId: game.id, browserId }).onConflictDoNothing();
    await tx.update(games).set({ adminClaimTokenHash: null }).where(eq(games.id, game.id));
    return { ok: true };
  });
}

/** Reloads the chain and throws if it is invalid, rolling back the transaction. */
export async function assertGameInvariants(tx: Tx, gameId: string): Promise<void> {
  const chain: ChainPlayer[] = await tx
    .select({
      id: players.id,
      status: players.status,
      targetId: players.targetPlayerId,
      contractId: players.contractId,
    })
    .from(players)
    .where(eq(players.gameId, gameId));
  assertInvariants(chain);
}
