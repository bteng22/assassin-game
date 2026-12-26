import { and, count, eq } from "drizzle-orm";
import { isGameAdmin, type Viewer } from "../auth";
import type { Db, Tx } from "../db/client";
import { contracts } from "../db/schema";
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
