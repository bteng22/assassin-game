"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { createGame } from "@/server/services/games";
import { ensureViewer } from "@/server/session";
import { field } from "../../ui/form-data";
import { errorMessage, type FormState } from "../../ui/messages";

export async function createGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  const name = field(formData, "name");
  const viewer = await ensureViewer();
  const result = await createGame(getDb(), viewer, { name });
  if (!result.ok) return { error: errorMessage(result.error), values: { name } };
  redirect(`/g/${result.gameId}/admin`);
}
