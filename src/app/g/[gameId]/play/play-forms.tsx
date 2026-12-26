"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "../../../ui/forms";
import { buttonStyles } from "../../../ui/styles";
import { assassinateAction, leaveGameAction } from "./actions";

export function LeaveGameForm({ gameId }: { gameId: string }) {
  return (
    <ActionForm action={leaveGameAction}>
      <input type="hidden" name="gameId" value={gameId} />
      <SubmitButton
        className={buttonStyles.danger}
        pendingText="Leaving…"
        confirmMessage="Leave this game? You can rejoin with the invite link before it starts."
      >
        Leave game
      </SubmitButton>
    </ActionForm>
  );
}

export function ConfirmAssassinationForm({
  gameId,
  targetId,
  contractId,
}: {
  gameId: string;
  targetId: string;
  contractId: string;
}) {
  return (
    <ActionForm action={assassinateAction} className="space-y-3">
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="expectedTargetId" value={targetId} />
      <input type="hidden" name="expectedContractId" value={contractId} />
      <SubmitButton className={buttonStyles.kill} pendingText="Reporting the hit…">
        Yes, it&apos;s done
      </SubmitButton>
      <Link href={`/g/${gameId}/play`} className={buttonStyles.secondary}>
        Not yet
      </Link>
    </ActionForm>
  );
}
