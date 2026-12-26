import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { getMyGame } from "@/server/queries/me";
import { getViewer } from "@/server/session";
import { Eyebrow, MissionCard } from "../../../../ui/card";
import { Loading } from "../../../../ui/loading";
import { ConfirmAssassinationForm } from "../play-forms";

export default function ConfirmPage({ params }: PageProps<"/g/[gameId]/play/confirm">) {
  return (
    <Suspense fallback={<Loading />}>
      <ConfirmContent params={params} />
    </Suspense>
  );
}

async function ConfirmContent({ params }: { params: PageProps<"/g/[gameId]/play/confirm">["params"] }) {
  const { gameId } = await params;
  const mine = await getMyGame(getDb(), await getViewer(), gameId);
  if (!mine) notFound();
  if (!mine.assignment) redirect(`/g/${gameId}/play`);
  const { targetName, targetId, contract, contractId } = mine.assignment;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Eyebrow>Report a hit</Eyebrow>
        <h1 className="font-display text-3xl uppercase leading-tight tracking-wide">
          Have you successfully completed your contract against {targetName}?
        </h1>
      </div>
      <MissionCard label="Your contract">
        <p className="break-words text-lg font-semibold leading-snug">{contract}</p>
      </MissionCard>
      <p className="text-sm text-soft">
        This can&apos;t be undone. {targetName} is wasted immediately, and you take over their target
        and contract.
      </p>
      <ConfirmAssassinationForm gameId={gameId} targetId={targetId} contractId={contractId} />
    </div>
  );
}
