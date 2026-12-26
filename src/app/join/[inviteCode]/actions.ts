"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { joinGame } from "@/server/services/players";
import { ensureViewer } from "@/server/session";
import { field } from "../../ui/form-data";
import { errorMessage, type FormState } from "../../ui/messages";

export async function joinGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  const displayName = field(formData, "displayName");
  const viewer = await ensureViewer();
  const result = await joinGame(getDb(), viewer, { inviteCode: field(formData, "inviteCode"), displayName });
  if (!result.ok) return { error: errorMessage(result.error), values: { displayName } };
  redirect(`/g/${result.gameId}/play`);
}
