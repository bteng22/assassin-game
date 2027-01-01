import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { getMyGame, type MyGame } from "@/server/queries/me";
import { getPublicGame } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Card, Eyebrow, MissionCard, StatusBadge, Stamp, StickyNote, WantedLevel } from "../../../ui/card";
import { Loading } from "../../../ui/loading";
import { LocalTime } from "../../../ui/local-time";
import { RefreshButton } from "../../../ui/refresh-button";
import { buttonStyles } from "../../../ui/styles";
import { LeaveGameForm } from "./play-forms";

export default function PlayPage({ params, searchParams }: PageProps<"/g/[gameId]/play">) {
  return (
    <Suspense fallback={<Loading />}>
      <PlayContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PlayContent({
  params,
  searchParams,
}: Pick<PageProps<"/g/[gameId]/play">, "params" | "searchParams">) {
  const { gameId } = await params;
  const { result } = await searchParams;
  const viewer = await getViewer();
  const db = getDb();
  const mine = await getMyGame(db, viewer, gameId);
  if (!mine) notFound();

  const header = (
    <div className="space-y-2">
      <Eyebrow>Player: {mine.me.displayName}</Eyebrow>
      <h1 className="break-words font-display text-3xl uppercase tracking-wide">{mine.game.name}</h1>
      <StatusBadge status={mine.game.status} />
    </div>
  );

  if (mine.game.status === "setup") {
    const roster = (await getPublicGame(db, viewer, gameId))?.roster ?? [];
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <p className="font-display text-xl uppercase tracking-wide">You&apos;re in, {mine.me.displayName}.</p>
          <p className="text-soft">
            Lay low. Once the Boss starts the game, refresh to get your target.
          </p>
          <RefreshButton className={buttonStyles.primary} />
        </Card>
        <Card title={`Crew (${roster.length})`}>
          <ul className="divide-y divide-line">
            {roster.map((player) => (
              <li key={player.displayName} className="py-2">
                {player.displayName}
              </li>
            ))}
          </ul>
        </Card>
        <LeaveGameForm gameId={gameId} />
      </div>
    );
  }

  const ended = mine.game.status === "completed" || mine.game.status === "cancelled";
  return (
    <div className="space-y-6">
      {header}
      {result === "eliminated" && mine.assignment && (
        <div role="status" className="rounded-xl border-2 border-alive bg-alive/10 p-3 text-alive">
          <p className="font-display text-xl uppercase tracking-wide">Target wasted.</p>
          <p className="text-sm">You&apos;ve inherited their target and contract. Keep moving.</p>
        </div>
      )}
      {mine.assignment && <ActiveDashboard mine={mine} />}
      {mine.me.status === "eliminated" && <EliminatedCard mine={mine} />}
      {mine.me.isWinner && <WinnerCard name={mine.me.displayName} />}
      {mine.game.status === "cancelled" && (
        <Card>
          <Stamp tone="muted">Mission failed</Stamp>
          <p className="text-soft">
            The Boss called this one off. Nobody wins.
          </p>
        </Card>
      )}
      {ended && (
        <Link href={`/g/${gameId}`} className={buttonStyles.secondary}>
          View results
        </Link>
      )}
      {(mine.myEliminations.length > 0 || mine.me.status === "eliminated") && <MyEliminations mine={mine} />}
      {mine.me.status === "eliminated" && (
        <Link href="/" className={buttonStyles.secondary}>
          Back to the map
        </Link>
      )}
    </div>
  );
}

function ActiveDashboard({ mine }: { mine: MyGame }) {
  const assignment = mine.assignment!;
  return (
    <>
      <MissionCard label="Mission">
        <div>
          <Eyebrow>Your target</Eyebrow>
          <p className="break-words font-display text-4xl uppercase leading-tight tracking-wide">{assignment.targetName}</p>
        </div>
        <div className="border-t border-line pt-4">
          <Eyebrow>Your contract</Eyebrow>
          <p className="mt-1 break-words text-lg font-semibold leading-snug">{assignment.contract}</p>
          {assignment.updatedByBoss && (
            <p className="mt-1 font-hud text-xs font-bold uppercase tracking-widest text-gold">
              Updated by the Boss
            </p>
          )}
        </div>
        <Link href={`/g/${mine.game.id}/play/confirm`} className={buttonStyles.kill}>
          Assassinate Target
        </Link>
      </MissionCard>
      <StickyNote>
        Complete your contract against {assignment.targetName} first, then report the hit. No cops, no cameras:
        nobody checks, but everybody talks.
      </StickyNote>
      <Card>
        <div className="flex items-center justify-between">
          <Eyebrow>Wanted level</Eyebrow>
          <WantedLevel hits={mine.me.eliminationCount} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat value={mine.game.activePlayerCount} label="Alive" />
          <Stat value={mine.me.eliminationCount} label="Your hits" />
          <Stat value={mine.game.playerCount - mine.game.activePlayerCount} label="Wasted" />
        </div>
        <RefreshButton />
      </Card>
    </>
  );
}

function EliminatedCard({ mine }: { mine: MyGame }) {
  return (
    <Card>
      <div className="py-4 text-center">
        <p className="font-display text-7xl uppercase tracking-wider text-wasted [text-shadow:0_0_24px_rgb(227_38_47/0.7)]">
          Wasted
        </p>
      </div>
      {mine.eliminatedBy && (
        <p className="text-soft">
          {mine.eliminatedBy.assassinName ? (
            <>
              <strong>{mine.eliminatedBy.assassinName}</strong> got you on{" "}
            </>
          ) : (
            <>The Boss took you out on </>
          )}
          <LocalTime date={mine.eliminatedBy.eliminatedAt} />. Respawning is not an option.
        </p>
      )}
    </Card>
  );
}

function WinnerCard({ name }: { name: string }) {
  return (
    <Card>
      <div className="space-y-2 py-2 text-center">
        <p className="text-5xl" aria-hidden>
          🔪
        </p>
        <Stamp tone="passed">Mission passed!</Stamp>
        <p className="font-hud text-sm font-bold uppercase tracking-[0.25em] text-alive">Respect +</p>
        <p className="text-soft">You&apos;re the last one standing, {name}.</p>
      </div>
    </Card>
  );
}

function MyEliminations({ mine }: { mine: MyGame }) {
  return (
    <Card title={`Your hits (${mine.myEliminations.length})`}>
      {mine.myEliminations.length === 0 ? (
        <p className="font-hud text-sm text-muted">None. You kept a low profile.</p>
      ) : (
        <ol className="space-y-3">
          {mine.myEliminations.map((e) => (
            <li key={e.victimName} className="border-l-4 border-wasted pl-3">
              <p className="font-display text-lg uppercase tracking-wide">{e.victimName}</p>
              <p className="text-sm text-soft">{e.contract}</p>
              <p className="text-xs text-muted">
                <LocalTime date={e.eliminatedAt} />
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <p className="font-display text-3xl">{value}</p>
      <p className="font-hud text-[11px] font-bold uppercase tracking-widest text-muted">{label}</p>
    </div>
  );
}
