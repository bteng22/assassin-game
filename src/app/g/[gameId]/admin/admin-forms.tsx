"use client";

import type { AdminAssignment } from "@/server/queries/admin";
import { ActionForm, SubmitButton } from "../../../ui/forms";
import { buttonStyles, inputStyles } from "../../../ui/styles";
import {
  addContractsAction,
  cancelGameAction,
  deleteContractAction,
  editContractAction,
  eliminatePlayerAction,
  removePlayerAction,
  replaceAssignedContractAction,
  startGameAction,
} from "./actions";

export function AddContractsForm({ gameId }: { gameId: string }) {
  return (
    <ActionForm action={addContractsAction} className="space-y-2">
      {(state) => (
        <>
          <input type="hidden" name="gameId" value={gameId} />
          <label className="block space-y-2">
            <span className="text-sm text-soft">Add contracts, one per line</span>
            <textarea
              name="text"
              rows={4}
              required
              className={inputStyles}
              placeholder={"Get your target to say \"pineapple\"\nGet a high five from your target"}
              defaultValue={state.values?.text}
            />
          </label>
          <SubmitButton className={buttonStyles.secondary} pendingText="Adding…">
            Add contracts
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ContractItem({
  gameId,
  contract,
}: {
  gameId: string;
  contract: { id: string; description: string };
}) {
  return (
    <li className="space-y-2 py-3">
      <p className="break-words font-hud">{contract.description}</p>
      <div className="flex gap-2">
        <details className="flex-1">
          <summary className={`${buttonStyles.small} cursor-pointer list-none`}>Edit</summary>
          <ActionForm action={editContractAction} className="mt-2 space-y-2">
            {(state) => (
              <>
                <input type="hidden" name="gameId" value={gameId} />
                <input type="hidden" name="contractId" value={contract.id} />
                <textarea
                  name="description"
                  rows={2}
                  required
                  maxLength={280}
                  className={inputStyles}
                  defaultValue={state.values?.description ?? contract.description}
                />
                <SubmitButton className={buttonStyles.small} pendingText="Saving…">
                  Save
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </details>
        <ActionForm action={deleteContractAction}>
          <input type="hidden" name="gameId" value={gameId} />
          <input type="hidden" name="contractId" value={contract.id} />
          <SubmitButton className={buttonStyles.smallDanger} pendingText="Deleting…">
            Delete
          </SubmitButton>
        </ActionForm>
      </div>
    </li>
  );
}

export function AssignmentItem({
  gameId,
  assignment,
  hunter,
}: {
  gameId: string;
  assignment: AdminAssignment;
  /** Whoever is hunting this player. They inherit this player's target if the Boss eliminates them. */
  hunter: { playerId: string; playerName: string };
}) {
  const isFinal = hunter.playerId === assignment.targetId;
  return (
    <li className="space-y-2 py-3">
      <p className="break-words">
        <strong>{assignment.playerName}</strong> <span className="text-muted">→</span>{" "}
        <strong>{assignment.targetName}</strong>
      </p>
      <p className="break-words font-hud text-sm text-soft">{assignment.contract}</p>
      <div className="flex flex-wrap gap-2">
        <details className="min-w-0 flex-1">
          <summary className={`${buttonStyles.small} cursor-pointer list-none`}>Edit contract</summary>
          <ActionForm action={replaceAssignedContractAction} className="mt-2 space-y-2">
            {(state) => (
              <>
                <input type="hidden" name="gameId" value={gameId} />
                <input type="hidden" name="playerId" value={assignment.playerId} />
                <input type="hidden" name="expectedContractId" value={assignment.contractId} />
                <textarea
                  name="description"
                  rows={2}
                  required
                  maxLength={280}
                  aria-label={`New contract for ${assignment.playerName}`}
                  className={inputStyles}
                  defaultValue={state.values?.description ?? assignment.contract}
                />
                <SubmitButton className={buttonStyles.small} pendingText="Saving…">
                  Save
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </details>
        <details className="min-w-0 flex-1">
          <summary className={`${buttonStyles.smallDanger} cursor-pointer list-none`}>Eliminate</summary>
          <ActionForm action={eliminatePlayerAction} className="mt-2 space-y-2">
            {(state) => (
              <>
                <input type="hidden" name="gameId" value={gameId} />
                <input type="hidden" name="playerId" value={assignment.playerId} />
                <input type="hidden" name="expectedInheritorId" value={hunter.playerId} />
                <input type="hidden" name="expectedTargetId" value={assignment.targetId} />
                {isFinal ? (
                  <p className="text-sm text-soft">
                    Only two are left, so <strong>{hunter.playerName}</strong> wins.
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-soft">
                      <strong>{hunter.playerName}</strong> will hunt <strong>{assignment.targetName}</strong>{" "}
                      next. Write them a new contract: {assignment.playerName}&apos;s current one may be known.
                    </p>
                    <textarea
                      name="newContract"
                      rows={2}
                      required
                      maxLength={280}
                      aria-label={`${hunter.playerName}'s new contract after eliminating ${assignment.playerName}`}
                      className={inputStyles}
                      placeholder="Get your target to…"
                      defaultValue={state.values?.newContract}
                    />
                  </>
                )}
                <SubmitButton
                  className={buttonStyles.smallDanger}
                  pendingText="Eliminating…"
                  confirmMessage={`Eliminate ${assignment.playerName}? This can't be undone.`}
                >
                  Eliminate {assignment.playerName}
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </details>
      </div>
    </li>
  );
}

export function RemovePlayerButton({ gameId, player }: { gameId: string; player: { id: string; displayName: string } }) {
  return (
    <ActionForm action={removePlayerAction}>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="playerId" value={player.id} />
      <SubmitButton
        className={buttonStyles.smallDanger}
        pendingText="Removing…"
        confirmMessage={`Remove ${player.displayName} from the game?`}
      >
        Remove
      </SubmitButton>
    </ActionForm>
  );
}

export function StartGameForm({ gameId, ready }: { gameId: string; ready: boolean }) {
  return (
    <ActionForm action={startGameAction}>
      <input type="hidden" name="gameId" value={gameId} />
      {ready ? (
        <SubmitButton
          pendingText="Starting…"
          confirmMessage="Start the game? Players and contracts will be locked, and everyone gets their target."
        >
          Start game
        </SubmitButton>
      ) : (
        <button type="button" disabled className={buttonStyles.primary}>
          Start game
        </button>
      )}
    </ActionForm>
  );
}

export function CancelGameForm({ gameId, label, confirmMessage }: { gameId: string; label: string; confirmMessage: string }) {
  return (
    <ActionForm action={cancelGameAction}>
      <input type="hidden" name="gameId" value={gameId} />
      <SubmitButton className={buttonStyles.danger} pendingText="Ending…" confirmMessage={confirmMessage}>
        {label}
      </SubmitButton>
    </ActionForm>
  );
}
