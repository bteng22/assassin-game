"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { claimAdmin } from "@/server/services/games";
import { ensureViewer } from "@/server/session";
import { field } from "../../../ui/form-data";
import { errorMessage, type FormState } from "../../../ui/messages";

export async function claimAdminAction(_state: FormState, formData: FormData): Promise<FormState> {
  const gameId = field(formData, "gameId");
  const result = await claimAdmin(getDb(), await ensureViewer(), { gameId, token: field(formData, "token") });
  if (!result.ok) return { error: errorMessage(result.error) };
  redirect(`/g/${gameId}/admin`);
}
