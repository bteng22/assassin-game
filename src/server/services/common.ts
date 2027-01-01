import { eq } from "drizzle-orm";
import type { Tx } from "../db/client";
import { games } from "../db/schema";
import type { Viewer } from "../auth";

export type ServiceError =
  /** The game does not exist, or was deleted and the viewer is not the super admin. */
  | "not_found"
  /** The viewer is not allowed to do this. */
  | "forbidden"
  /** The browser has no session yet. The action layer must create one first. */
  | "no_session"
  | "game_not_in_setup"
  | "game_not_active"
  | "game_already_ended"
  | "invalid_name"
  | "name_taken"
  | "game_full"
  | "invalid_contract"
  | "too_many_contracts"
  | "too_few_players"
  | "not_enough_contracts"
  | "not_a_player"
  /** The player has been eliminated. */
  | "not_active"
  /** The player has no assignment, e.g. they already won. */
  | "no_assignment"
  /** The assignment the player confirmed is no longer their current one. */
  | "stale"
  /** The assignment an admin was editing changed or ended before they saved. */
  | "assignment_changed"
  /** Admins can see every assignment, so they can't also hold a seat in the game. */
  | "admin_cannot_play"
  | "invalid_token";

export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: ServiceError };

export const fail = (error: ServiceError) => ({ ok: false as const, error });

/** Trims a contract; null if it's empty or longer than MAX_CONTRACT_LENGTH. */
export function normalizeContract(raw: string): string | null {
  const description = raw.trim();
  if (description.length === 0 || description.length > MAX_CONTRACT_LENGTH) return null;
  return description;
}

export const MAX_GAME_NAME = 60;
export const MAX_DISPLAY_NAME = 30;
export const MAX_CONTRACT_LENGTH = 280;
export const MAX_CONTRACTS = 500;
export const DEFAULT_GAME_NAME = "Assassin Game";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** IDs come from URLs and form fields; reject anything that is not a UUID before it reaches SQL. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export type LockedGame = typeof games.$inferSelect;

/**
 * Locks the game row for the rest of the transaction. Every mutation of a game starts here, which
 * serializes all writes within one game while leaving other games unblocked.
 */
export async function lockGame(tx: Tx, viewer: Viewer, gameId: string): Promise<LockedGame | null> {
  if (!isUuid(gameId)) return null;
  const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
  if (!game) return null;
  if (game.deletedAt && !viewer.isSuperAdmin) return null;
  return game;
}

/** Postgres unique_violation, raised directly or wrapped by Drizzle. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  for (let e = error as { code?: string; constraint?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === "23505") return constraint === undefined || e.constraint === constraint;
  }
  return false;
}
