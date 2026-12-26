import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { getJoinInfo } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Eyebrow, StickyNote } from "../../ui/card";
import { Loading } from "../../ui/loading";
import { JoinForm } from "./join-form";

export default function JoinPage({ params }: PageProps<"/join/[inviteCode]">) {
  return (
    <Suspense fallback={<Loading />}>
      <JoinContent params={params} />
    </Suspense>
  );
}

async function JoinContent({ params }: { params: PageProps<"/join/[inviteCode]">["params"] }) {
  const { inviteCode } = await params;
  const info = await getJoinInfo(getDb(), await getViewer(), inviteCode);
  if (!info) notFound();
  if (info.alreadyJoined) redirect(`/g/${info.gameId}/play`);

  if (info.status !== "setup") {
    return (
      <div className="space-y-4">
        <h1 className="break-words font-display text-3xl">{info.name}</h1>
        <p className="text-soft">
          {info.status === "active"
            ? "This game has already started, so it can't be joined. The crew is locked in."
            : "This game has ended."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Eyebrow>You&apos;ve been recruited</Eyebrow>
        <h1 className="break-words font-display text-3xl">{info.name}</h1>
        <p className="text-soft">Join the crew. You&apos;ll get your target when the game starts.</p>
      </div>
      <JoinForm inviteCode={inviteCode} />
      <StickyNote>
        <strong>Use your main browser.</strong> Your spot is saved in this browser only. If you opened
        this link inside another app (like Instagram or WhatsApp), open it in Safari or Chrome first, or
        you may lose access later.
      </StickyNote>
    </div>
  );
}
