"use client";

import { ActionForm, SubmitButton } from "../ui/forms";
import { ShareLink } from "../ui/share-link";
import { buttonStyles, inputStyles } from "../ui/styles";
import { createAdminLinkAction, deleteGameAction, signInAction } from "./actions";

export function SignInForm() {
  return (
    <ActionForm action={signInAction} className="space-y-3">
      <label className="block space-y-2">
        <span className="text-sm text-soft">Super admin code</span>
        <input
          name="code"
          type="password"
          required
          autoComplete="current-password"
          className={inputStyles}
        />
      </label>
      <SubmitButton pendingText="Checking…">Sign in</SubmitButton>
    </ActionForm>
  );
}

export function AdminLinkForm({ gameId, gameName }: { gameId: string; gameName: string }) {
  return (
    <ActionForm action={createAdminLinkAction} className="space-y-2">
      {(state) => (
        <>
          <input type="hidden" name="gameId" value={gameId} />
          {state.values?.link ? (
            <>
              <p className="text-sm text-soft">
                Send this to the new admin. It works once, and it&apos;s only shown now.
              </p>
              <ShareLink url={state.values.link} shareTitle={`Admin link for ${gameName}`} />
            </>
          ) : (
            <SubmitButton
              className={buttonStyles.small}
              pendingText="Generating…"
              confirmMessage="Generate a new admin link? Any earlier unused link stops working."
            >
              New admin link
            </SubmitButton>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function DeleteGameForm({ gameId, gameName }: { gameId: string; gameName: string }) {
  return (
    <ActionForm action={deleteGameAction}>
      <input type="hidden" name="gameId" value={gameId} />
      <SubmitButton
        className={buttonStyles.smallDanger}
        pendingText="Deleting…"
        confirmMessage={`Delete "${gameName}"? It disappears from the site, and a game in progress is cancelled. The data is kept.`}
      >
        Delete
      </SubmitButton>
    </ActionForm>
  );
}
