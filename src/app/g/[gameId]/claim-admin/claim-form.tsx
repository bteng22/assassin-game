"use client";

import { ActionForm, SubmitButton } from "../../../ui/forms";
import { claimAdminAction } from "./actions";

export function ClaimAdminForm({ gameId, token }: { gameId: string; token: string }) {
  return (
    <ActionForm action={claimAdminAction}>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="token" value={token} />
      <SubmitButton pendingText="Promoting…">Become admin</SubmitButton>
    </ActionForm>
  );
}
