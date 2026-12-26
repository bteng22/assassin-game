"use client";

import { ActionForm, SubmitButton } from "../../ui/forms";
import { inputStyles } from "../../ui/styles";
import { createGameAction } from "./actions";

export function CreateGameForm() {
  return (
    <ActionForm action={createGameAction} className="space-y-4">
      {(state) => (
        <>
          <label className="block space-y-2">
            <span className="font-display text-lg">Game name</span>
            <input
              name="name"
              className={inputStyles}
              placeholder="Assassin Game"
              maxLength={60}
              defaultValue={state.values?.name}
              autoComplete="off"
            />
          </label>
          <SubmitButton pendingText="Creating…">Create game</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
