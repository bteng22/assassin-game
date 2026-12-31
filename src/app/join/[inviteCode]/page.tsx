import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { getJoinInfo } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Card, Eyebrow, StickyNote } from "../../ui/card";
import { Loading } from "../../ui/loading";
import { buttonStyles } from "../../ui/styles";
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
  const viewer = await getViewer();
  const info = await getJoinInfo(getDb(), viewer, inviteCode);
  if (!info) notFound();
  if (info.alreadyJoined) redirect(`/g/${info.gameId}/play`);

  if (info.viewerIsAdmin && info.status === "setup") {
    return (
      <div className="space-y-4">
        <h1 className="break-words font-display text-3xl">{info.name}</h1>
        <Card>
          <p className="text-soft">
            You&apos;re the Boss of this game. The Boss can see every target and contract, so you can&apos;t play in it.
          </p>
          <Link href={`/g/${info.gameId}/admin`} className={buttonStyles.secondary}>
            Manage game
          </Link>
        </Card>
      </div>
    );
  }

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
