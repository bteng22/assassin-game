import { cookies } from "next/headers";
import { createBrowser, resolveViewer, type Viewer } from "./auth";
import { getDb } from "./db/client";

const COOKIE_NAME = "sid";
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60; // The maximum browsers allow.

/** Reads the session cookie. Works in pages and Server Actions. */
export async function getViewer(): Promise<Viewer> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return resolveViewer(getDb(), token, process.env.SUPER_ADMIN_CODE);
}

/**
 * Returns the viewer, creating a browser identity and session cookie if there is none.
 * Only callable from Server Actions, because pages cannot set cookies.
 */
export async function ensureViewer(): Promise<Viewer & { browserId: string }> {
  const viewer = await getViewer();
  if (viewer.browserId) return { ...viewer, browserId: viewer.browserId };

  const { browserId, token } = await createBrowser(getDb());
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  return { browserId, isSuperAdmin: false };
}
