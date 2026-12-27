import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { listHomepageGames, type GameListItem } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Card, StatusBadge, StickyNote } from "./ui/card";
import { Loading } from "./ui/loading";
import { LocalTime } from "./ui/local-time";
import { buttonStyles } from "./ui/styles";

export default function Home() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="font-display text-4xl uppercase leading-[1.05] tracking-wide">
          Someone in this Airbnb is going to be{" "}
          <span className="text-wasted [text-shadow:0_0_18px_rgb(227_38_47/0.6)]">WASTED.</span>
        </h1>
        <p className="text-soft">
          Everyone gets a secret target and a secret contract. Pull off the job, waste your target, and
          take over theirs. Last one standing wins.
        </p>
        <Link href="/games/new" className={buttonStyles.primary}>
          Create a game
        </Link>
      </div>
      <Suspense fallback={<Loading />}>
        <GameLists />
      </Suspense>
      <Card title="How it works">
        <ol className="list-decimal space-y-1 pl-5 text-soft">
          <li>The Boss sets up the game and writes the contracts.</li>
          <li>The crew joins with the invite link.</li>
          <li>Everyone gets one target and one contract.</li>
          <li>Pull off your contract, then report the hit. Wasted players are out.</li>
        </ol>
      </Card>
      <StickyNote>
        &ldquo;And remember, to survive don&apos;t ever, for any reason, do anything, to anyone, for any reason, ever, no
        matter what, no matter where, or who, or who you are with, or where you are going, or where
        you&apos;ve been, ever, for any reason whatsoever.&rdquo;
      </StickyNote>
    </div>
  );
}

async function GameLists() {
  const { active, past } = await listHomepageGames(getDb(), await getViewer());
  return (
    <>
      <section className="space-y-3">
        <h2 className="font-display text-2xl uppercase tracking-wide">Active jobs</h2>
        {active.length === 0 ? (
          <p className="font-hud text-sm text-muted">No jobs running. Fallbrook is suspiciously quiet.</p>
        ) : (
          <ul className="space-y-3">
            {active.map((game) => (
              <GameRow key={game.id} game={game} />
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-2xl uppercase tracking-wide">Past jobs</h2>
        {past.length === 0 ? (
          <p className="font-hud text-sm text-muted">No finished jobs yet.</p>
        ) : (
          <ul className="space-y-3">
            {past.map((game) => (
              <GameRow key={game.id} game={game} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function GameRow({ game }: { game: GameListItem }) {
  const ended = game.status === "completed" || game.status === "cancelled";
  return (
    <li className="space-y-2 rounded-xl border border-line bg-card/90 p-4">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/g/${game.id}`} className="min-w-0 break-words font-display text-xl uppercase tracking-wide underline-offset-4 hover:underline">
          {game.name}
        </Link>
        <StatusBadge status={game.status} />
      </div>
      <p className="font-hud text-sm text-muted">
        {game.playerCount} {game.playerCount === 1 ? "player" : "players"}
        {game.status === "completed" && game.winnerName && <> · Winner: {game.winnerName}</>}
        {ended && game.endedAt && (
          <>
            {" "}
            · <LocalTime date={game.endedAt} />
          </>
        )}
      </p>
      {(game.viewerIsPlayer || game.viewerIsAdmin) && (
        <div className="flex flex-wrap gap-2">
          {game.viewerIsPlayer && (
            <Link href={`/g/${game.id}/play`} className={buttonStyles.small}>
              Your mission
            </Link>
          )}
          {game.viewerIsAdmin && !ended && (
            <Link href={`/g/${game.id}/admin`} className={buttonStyles.small}>
              Manage game
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
