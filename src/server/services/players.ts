import { and, count, eq } from "drizzle-orm";
import { MAX_PLAYERS } from "@/game/engine";
import { findMyPlayer, isGameAdmin, isListedGameAdmin, type Viewer } from "../auth";
import type { Db } from "../db/client";
import { games, players } from "../db/schema";
import {
  MAX_DISPLAY_NAME,
  fail,
  isUniqueViolation,
  isUuid,
  lockGame,
  type Result,
} from "./common";

export function normalizeDisplayName(raw: string): { name: string; key: string } | null {
  const name = raw.trim();
  if (name.length === 0 || name.length > MAX_DISPLAY_NAME) return null;
  return { name, key: name.toLowerCase() };
}

/** Joining again from the same browser returns the existing seat instead of creating a second one. */
export async function joinGame(
  db: Db,
  viewer: Viewer,
  input: { inviteCode: string; displayName: string },
): Promise<Result<{ gameId: string; playerId: string; alreadyJoined: boolean }>> {
  if (!viewer.browserId) return fail("no_session");
  const browserId = viewer.browserId;

  const [found] = await db
    .select({ id: games.id })
    .from(games)
    .where(eq(games.inviteCode, input.inviteCode));
  if (!found) return fail("not_found");

  try {
    return await db.transaction(async (tx) => {
      const game = await lockGame(tx, viewer, found.id);
      if (!game || game.deletedAt) return fail("not_found");

      const existing = await findMyPlayer(tx, viewer, game.id);
      if (existing) return { ok: true, gameId: game.id, playerId: existing.id, alreadyJoined: true };

      // The super admin may play; a seat then hides that game's assignments from them.
      if (await isListedGameAdmin(tx, viewer, game.id)) return fail("admin_cannot_play");
      if (game.status !== "setup") return fail("game_not_in_setup");
      const normalized = normalizeDisplayName(input.displayName);
      if (!normalized) return fail("invalid_name");

      const [{ total }] = await tx
        .select({ total: count() })
        .from(players)
        .where(eq(players.gameId, game.id));
      if (total >= MAX_PLAYERS) return fail("game_full");

      const [taken] = await tx
        .select({ id: players.id })
        .from(players)
        .where(and(eq(players.gameId, game.id), eq(players.displayNameKey, normalized.key)));
      if (taken) return fail("name_taken");

      const [player] = await tx
        .insert(players)
        .values({
          gameId: game.id,
          browserId,
          displayName: normalized.name,
          displayNameKey: normalized.key,
        })
        .returning({ id: players.id });
      return { ok: true, gameId: game.id, playerId: player.id, alreadyJoined: false };
    });
  } catch (error) {
    // The game lock makes these unreachable in practice; the constraints are the backstop.
    if (isUniqueViolation(error, "players_unique_name")) return fail("name_taken");
    throw error;
  }
}

export async function leaveGame(db: Db, viewer: Viewer, input: { gameId: string }): Promise<Result> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    const me = await findMyPlayer(tx, viewer, game.id);
    if (!me) return fail("not_a_player");
    if (game.status !== "setup") return fail("game_not_in_setup");
    await tx.delete(players).where(eq(players.id, me.id));
    return { ok: true };
  });
}

export async function removePlayer(
  db: Db,
  viewer: Viewer,
  input: { gameId: string; playerId: string },
): Promise<Result> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, viewer, input.gameId);
    if (!game) return fail("not_found");
    if (!(await isGameAdmin(tx, viewer, game.id))) return fail("forbidden");
    if (game.status !== "setup") return fail("game_not_in_setup");
    if (!isUuid(input.playerId)) return fail("not_found");
    const deleted = await tx
      .delete(players)
      .where(and(eq(players.id, input.playerId), eq(players.gameId, game.id)))
      .returning({ id: players.id });
    if (deleted.length === 0) return fail("not_found");
    return { ok: true };
  });
}
