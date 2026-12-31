import { and, count, eq } from "drizzle-orm";
import { findMyPlayer, isGameAdmin, type Viewer } from "../auth";
import type { Db, Tx } from "../db/client";
import { contracts, players } from "../db/schema";
import { assertGameInvariants } from "./games";
import {
  MAX_CONTRACTS,
  MAX_CONTRACT_LENGTH,
  fail,
  isUuid,
  lockGame,
  type LockedGame,
  type Result,
} from "./common";

/** Contracts can only change while the game is in setup, and only by an admin. */
async function lockForContractEdit(
  tx: Tx,
  viewer: Viewer,
  gameId: string,
): Promise<{ ok: true; game: LockedGame } | ReturnType<typeof fail>> {
  const game = await lockGame(tx, viewer, gameId);
  if (!game) return fail("not_found");
  if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
  if (game.status !== "setup") return fail("game_not_in_setup");
  return { ok: true, game };
}

function normalizeContract(raw: string): string | null {
  const description = raw.trim();
  if (description.length === 0 || description.length > MAX_CONTRACT_LENGTH) return null;
  return description;
}

/** Adds one contract per non-empty line. Duplicate text is allowed. */
export async function addContracts(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; text: string },
): Promise<Result<{ added: number }>> {
  const lines = input.text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return fail("invalid_contract");
  const descriptions = lines.map(normalizeContract);
  if (descriptions.some((d) => d === null)) return fail("invalid_contract");

  return db.transaction(async (tx) => {
    const locked = await lockForContractEdit(tx, viewer, input.gameId);
    if (!locked.ok) return locked;
    const [{ total }] = await tx
      .select({ total: count() })
      .from(contracts)
      .where(eq(contracts.gameId, locked.game.id));
    if (total + descriptions.length > MAX_CONTRACTS) return fail("too_many_contracts");
    await tx
      .insert(contracts)
      .values(descriptions.map((description) => ({ gameId: locked.game.id, description: description! })));
    return { ok: true, added: descriptions.length };
  });
}

export async function editContract(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; contractId: string; description: string },
): Promise<Result> {
  const description = normalizeContract(input.description);
  if (!description) return fail("invalid_contract");
  return db.transaction(async (tx) => {
    const locked = await lockForContractEdit(tx, viewer, input.gameId);
    if (!locked.ok) return locked;
    if (!isUuid(input.contractId)) return fail("not_found");
    const updated = await tx
      .update(contracts)
      .set({ description })
      .where(and(eq(contracts.id, input.contractId), eq(contracts.gameId, locked.game.id)))
      .returning({ id: contracts.id });
    return updated.length === 0 ? fail("not_found") : { ok: true };
  });
}

/**
 * Admin only, during play. Gives an active player a new contract in place of the one the admin saw.
 * The new text gets its own row, so confirmations made against the old contract are rejected as
 * stale and completed contracts in the history are never rewritten.
 */
export async function replaceAssignedContract(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; playerId: string; expectedContractId: string; description: string },
): Promise<Result<{ changed: boolean }>> {
  const description = normalizeContract(input.description);
  if (!description) return fail("invalid_contract");
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
    if (await findMyPlayer(tx, viewer, game.id)) return fail("admin_cannot_play");
    if (game.status !== "active") return fail("game_not_active");
    if (!isUuid(input.playerId) || !isUuid(input.expectedContractId)) return fail("not_found");

    const [row] = await tx
      .select({ status: players.status, contractId: players.contractId, current: contracts.description })
      .from(players)
      .leftJoin(contracts, eq(contracts.id, players.contractId))
      .where(and(eq(players.id, input.playerId), eq(players.gameId, game.id)));
    if (!row) return fail("not_found");
    if (row.status !== "active" || row.contractId !== input.expectedContractId) {
      return fail("assignment_changed");
    }
    if (row.current === description) return { ok: true, changed: false };

    const [{ total }] = await tx
      .select({ total: count() })
      .from(contracts)
      .where(eq(contracts.gameId, game.id));
    if (total >= MAX_CONTRACTS) return fail("too_many_contracts");

    const [created] = await tx
      .insert(contracts)
      .values({ gameId: game.id, description })
      .returning({ id: contracts.id });
    await tx
      .update(players)
      .set({ contractId: created.id, contractReplacedByBoss: true })
      .where(eq(players.id, input.playerId));
    await assertGameInvariants(tx, game.id);
    return { ok: true, changed: true };
  });
}

export async function deleteContract(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; contractId: string },
): Promise<Result> {
  return db.transaction(async (tx) => {
    const locked = await lockForContractEdit(tx, viewer, input.gameId);
    if (!locked.ok) return locked;
    if (!isUuid(input.contractId)) return fail("not_found");
    const deleted = await tx
      .delete(contracts)
      .where(and(eq(contracts.id, input.contractId), eq(contracts.gameId, locked.game.id)))
      .returning({ id: contracts.id });
    return deleted.length === 0 ? fail("not_found") : { ok: true };
  });
}
