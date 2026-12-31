import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "./db/client";
import { browsers, gameAdmins, players } from "./db/schema";

/** Who is making the request. Anonymous visitors have no browser row yet. */
export type Viewer = { browserId: string | null; isSuperAdmin: boolean };

export const ANONYMOUS: Viewer = { browserId: null, isSuperAdmin: false };

/** 32 random bytes, base64url. Used for session cookies, invite codes and admin links. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Creates a browser identity. The caller stores the returned token in the session cookie. */
export async function createBrowser(db: Db | Tx): Promise<{ browserId: string; token: string }> {
  const token = randomToken();
  const [row] = await db
    .insert(browsers)
    .values({ tokenHash: sha256(token) })
    .returning({ id: browsers.id });
  return { browserId: row.id, token };
}

/**
 * Resolves a session cookie into a viewer. A super admin sign-in only counts while it matches the
 * current SUPER_ADMIN_CODE, so changing the code signs every super admin out.
 */
export async function resolveViewer(
  db: Db,
  token: string | undefined,
  superAdminCode: string | undefined,
): Promise<Viewer> {
  if (!token) return ANONYMOUS;
  const [row] = await db
    .select({ id: browsers.id, superAdminCodeHash: browsers.superAdminCodeHash })
    .from(browsers)
    .where(eq(browsers.tokenHash, sha256(token)));
  if (!row) return ANONYMOUS;
  const isSuperAdmin =
    !!superAdminCode &&
    !!row.superAdminCodeHash &&
    hashesEqual(row.superAdminCodeHash, sha256(superAdminCode));
  return { browserId: row.id, isSuperAdmin };
}

/** Super admin sign-in. Returns false for a wrong code or when no code is configured. */
export async function signInSuperAdmin(
  db: Db,
  browserId: string,
  submittedCode: string,
  superAdminCode: string | undefined,
): Promise<boolean> {
  if (!superAdminCode) return false;
  const expected = sha256(superAdminCode);
  if (!hashesEqual(sha256(submittedCode), expected)) return false;
  await db.update(browsers).set({ superAdminCodeHash: expected }).where(eq(browsers.id, browserId));
  return true;
}

export async function signOutSuperAdmin(db: Db, browserId: string): Promise<void> {
  await db.update(browsers).set({ superAdminCodeHash: null }).where(eq(browsers.id, browserId));
}

export async function isGameAdmin(db: Db | Tx, viewer: Viewer, gameId: string): Promise<boolean> {
  if (viewer.isSuperAdmin) return true;
  return isListedGameAdmin(db, viewer, gameId);
}

/** An admin of this particular game (its creator or a claimed admin link), ignoring super admin rights. */
export async function isListedGameAdmin(db: Db | Tx, viewer: Viewer, gameId: string): Promise<boolean> {
  if (!viewer.browserId) return false;
  const [row] = await db
    .select({ gameId: gameAdmins.gameId })
    .from(gameAdmins)
    .where(and(eq(gameAdmins.gameId, gameId), eq(gameAdmins.browserId, viewer.browserId)));
  return !!row;
}

/** The viewer's own seat in a game, if any. */
export async function findMyPlayer(db: Db | Tx, viewer: Viewer, gameId: string) {
  if (!viewer.browserId) return null;
  const [row] = await db
    .select()
    .from(players)
    .where(and(eq(players.gameId, gameId), eq(players.browserId, viewer.browserId)));
  return row ?? null;
}
