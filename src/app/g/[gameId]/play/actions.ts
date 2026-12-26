"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { assassinate } from "@/server/services/assassinate";
import { leaveGame } from "@/server/services/players";
import { getViewer } from "@/server/session";
import { field } from "../../../ui/form-data";
import { errorMessage, type FormState } from "../../../ui/messages";

export async function leaveGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  const result = await leaveGame(getDb(), await getViewer(), { gameId: field(formData, "gameId") });
  if (!result.ok) return { error: errorMessage(result.error) };
  redirect("/");
}

/** The form carries the target and contract the player saw, so retries and stale pages are safe. */
export async function assassinateAction(_state: FormState, formData: FormData): Promise<FormState> {
  const gameId = field(formData, "gameId");
  const result = await assassinate(getDb(), await getViewer(), {
    gameId,
    expectedTargetId: field(formData, "expectedTargetId"),
    expectedContractId: field(formData, "expectedContractId"),
  });
  if (!result.ok) return { error: errorMessage(result.error) };
  redirect(`/g/${gameId}/play?result=${result.isFinal ? "won" : "eliminated"}`);
}
