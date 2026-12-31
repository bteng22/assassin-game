import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isGameAdmin } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { getPublicGame } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Card, Eyebrow } from "../../../ui/card";
import { Loading } from "../../../ui/loading";
import { buttonStyles } from "../../../ui/styles";
import { ClaimAdminForm } from "./claim-form";

export const metadata: Metadata = { robots: { index: false } };

// Messaging apps open links to build previews, so this page only shows a button. The claim
// happens when the button's form is submitted.

export default function ClaimAdminPage({ params, searchParams }: PageProps<"/g/[gameId]/claim-admin">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClaimAdminContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ClaimAdminContent({
  params,
  searchParams,
}: Pick<PageProps<"/g/[gameId]/claim-admin">, "params" | "searchParams">) {
  const { gameId } = await params;
  const { token } = await searchParams;
  const db = getDb();
  const viewer = await getViewer();
  const game = await getPublicGame(db, viewer, gameId);
  if (!game) notFound();

  const header = (
    <div className="space-y-2">
      <Eyebrow>You&apos;re the new Boss</Eyebrow>
      <h1 className="break-words font-display text-3xl uppercase tracking-wide">{game.name}</h1>
    </div>
  );

  if (await isGameAdmin(db, viewer, game.id)) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <p className="text-soft">You&apos;re already an admin of this game.</p>
          <Link href={`/g/${game.id}/admin`} className={buttonStyles.primary}>
            Manage game
          </Link>
        </Card>
      </div>
    );
  }

  if (typeof token !== "string" || !token || (game.status !== "setup" && game.status !== "active")) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <p className="text-soft">
            {typeof token === "string" && token
              ? "This game has already ended, so it doesn't need a new admin."
              : "This admin link is incomplete. Ask for a new one."}
          </p>
        </Card>
      </div>
    );
  }

  if (game.viewerIsPlayer) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <p className="text-soft">
            You&apos;re playing in this game, so you can&apos;t also run it. The Boss can see every target and
            contract. Open this link in a browser that hasn&apos;t joined the game.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      <Card title="Boss (admin)">
        <p className="text-sm text-soft">
          You&apos;ve been asked to run this game. As admin you can manage players and contracts, start the game
          and call it off. During the game you&apos;ll see every target and contract so you can swap out ones
          that don&apos;t work, which is why the Boss can&apos;t play.
        </p>
        <p className="text-sm text-soft">The link works once, and only in this browser.</p>
        <ClaimAdminForm gameId={game.id} token={token} />
      </Card>
    </div>
  );
}
