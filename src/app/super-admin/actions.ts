"use server";

import { refresh } from "next/cache";
import { signInSuperAdmin, signOutSuperAdmin } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { requestOrigin } from "@/server/request-origin";
import { createAdminClaimLink, deleteGame } from "@/server/services/games";
import { ensureViewer, getViewer } from "@/server/session";
import { field } from "../ui/form-data";
import { errorMessage, type FormState } from "../ui/messages";

// Super admin permissions are checked by each service, so these actions are safe to call directly.

export async function signInAction(_state: FormState, formData: FormData): Promise<FormState> {
  const viewer = await ensureViewer();
  const ok = await signInSuperAdmin(getDb(), viewer.browserId, field(formData, "code"), process.env.SUPER_ADMIN_CODE);
  if (!ok) return { error: "That code is wrong." };
  refresh();
  return { error: null };
}

export async function signOutAction(): Promise<void> {
  const viewer = await getViewer();
  if (viewer.browserId) await signOutSuperAdmin(getDb(), viewer.browserId);
  refresh();
}

/** Returns the new one-time link in `values.link`, so it is shown once and never stored. */
export async function createAdminLinkAction(_state: FormState, formData: FormData): Promise<FormState> {
  const gameId = field(formData, "gameId");
  const result = await createAdminClaimLink(getDb(), await getViewer(), { gameId });
  if (!result.ok) return { error: errorMessage(result.error) };
  const link = `${await requestOrigin()}/g/${gameId}/claim-admin?token=${encodeURIComponent(result.token)}`;
  return { error: null, values: { link } };
}

export async function deleteGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  const result = await deleteGame(getDb(), await getViewer(), { gameId: field(formData, "gameId") });
  if (!result.ok) return { error: errorMessage(result.error) };
  refresh();
  return { error: null };
}
