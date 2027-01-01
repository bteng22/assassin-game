"use server";

import { refresh } from "next/cache";
import { getDb } from "@/server/db/client";
import type { Result } from "@/server/services/common";
import { eliminateByAdmin } from "@/server/services/assassinate";
import { addContracts, deleteContract, editContract, replaceAssignedContract } from "@/server/services/contracts";
import { cancelGame, startGame } from "@/server/services/games";
import { removePlayer } from "@/server/services/players";
import { getViewer } from "@/server/session";
import { field } from "../../../ui/form-data";
import { errorMessage, type FormState } from "../../../ui/messages";

// Admin permissions are checked by each service, so these actions are safe to call directly.

function toState(result: Result, values?: Record<string, string>): FormState {
  if (!result.ok) return { error: errorMessage(result.error), values };
  refresh();
  return { error: null };
}

export async function addContractsAction(_state: FormState, formData: FormData): Promise<FormState> {
  const text = field(formData, "text");
  const result = await addContracts(getDb(), await getViewer(), { gameId: field(formData, "gameId"), text });
  return toState(result, { text });
}

export async function editContractAction(_state: FormState, formData: FormData): Promise<FormState> {
  const description = field(formData, "description");
  const result = await editContract(getDb(), await getViewer(), {
    gameId: field(formData, "gameId"),
    contractId: field(formData, "contractId"),
    description,
  });
  return toState(result, { description });
}

export async function deleteContractAction(_state: FormState, formData: FormData): Promise<FormState> {
  const result = await deleteContract(getDb(), await getViewer(), {
    gameId: field(formData, "gameId"),
    contractId: field(formData, "contractId"),
  });
  return toState(result);
}

export async function replaceAssignedContractAction(_state: FormState, formData: FormData): Promise<FormState> {
  const description = field(formData, "description");
  const result = await replaceAssignedContract(getDb(), await getViewer(), {
    gameId: field(formData, "gameId"),
    playerId: field(formData, "playerId"),
    expectedContractId: field(formData, "expectedContractId"),
    description,
  });
  return toState(result, { description });
}

export async function eliminatePlayerAction(_state: FormState, formData: FormData): Promise<FormState> {
  const newContract = field(formData, "newContract");
  const result = await eliminateByAdmin(getDb(), await getViewer(), {
    gameId: field(formData, "gameId"),
    playerId: field(formData, "playerId"),
    expectedInheritorId: field(formData, "expectedInheritorId"),
    expectedTargetId: field(formData, "expectedTargetId"),
    newContract,
  });
  return toState(result, { newContract });
}

export async function removePlayerAction(_state: FormState, formData: FormData): Promise<FormState> {
  const result = await removePlayer(getDb(), await getViewer(), {
    gameId: field(formData, "gameId"),
    playerId: field(formData, "playerId"),
  });
  return toState(result);
}

export async function startGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  return toState(await startGame(getDb(), await getViewer(), { gameId: field(formData, "gameId") }));
}

export async function cancelGameAction(_state: FormState, formData: FormData): Promise<FormState> {
  return toState(await cancelGame(getDb(), await getViewer(), { gameId: field(formData, "gameId") }));
}
