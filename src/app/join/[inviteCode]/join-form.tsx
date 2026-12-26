"use client";

import { ActionForm, SubmitButton } from "../../ui/forms";
import { inputStyles } from "../../ui/styles";
import { joinGameAction } from "./actions";

export function JoinForm({ inviteCode }: { inviteCode: string }) {
  return (
    <ActionForm action={joinGameAction} className="space-y-4">
      {(state) => (
        <>
          <input type="hidden" name="inviteCode" value={inviteCode} />
          <label className="block space-y-2">
            <span className="font-display text-lg">Your name</span>
            <input
              name="displayName"
              className={inputStyles}
              placeholder="What your friends call you"
              required
              maxLength={30}
              defaultValue={state.values?.displayName}
              autoComplete="nickname"
            />
          </label>
          <SubmitButton pendingText="Joining…">Join game</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
