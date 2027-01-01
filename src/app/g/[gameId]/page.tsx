import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { getPublicGame, type PublicGame } from "@/server/queries/public";
import { getViewer } from "@/server/session";
import { Card, Eyebrow, StatusBadge, Stamp } from "../../ui/card";
import { Loading } from "../../ui/loading";
import { LocalTime } from "../../ui/local-time";
import { RefreshButton } from "../../ui/refresh-button";
import { buttonStyles } from "../../ui/styles";

export default function GamePage({ params }: PageProps<"/g/[gameId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <GameContent params={params} />
    </Suspense>
  );
}

async function GameContent({ params }: { params: PageProps<"/g/[gameId]">["params"] }) {
  const { gameId } = await params;
  const game = await getPublicGame(getDb(), await getViewer(), gameId);
  if (!game) notFound();
  const ended = game.status === "completed" || game.status === "cancelled";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Eyebrow>{ended ? "Past job" : "Active job"}</Eyebrow>
        <h1 className="break-words font-display text-3xl uppercase tracking-wide">{game.name}</h1>
        <StatusBadge status={game.status} />
      </div>

      {(game.viewerIsPlayer || (game.viewerIsAdmin && !ended)) && (
        <div className="flex gap-2">
          {game.viewerIsPlayer && (
            <Link href={`/g/${game.id}/play`} className={buttonStyles.secondary}>
              Your mission
            </Link>
          )}
          {game.viewerIsAdmin && !ended && (
            <Link href={`/g/${game.id}/admin`} className={buttonStyles.secondary}>
              Manage game
            </Link>
          )}
        </div>
      )}

      {game.status === "completed" && <Results game={game} />}
      {game.status === "cancelled" && (
        <Card>
          <Stamp tone="muted">Mission failed</Stamp>
          <p className="text-soft">
            The Boss called this one off early. There is no winner.
          </p>
          <Dates game={game} />
        </Card>
      )}
      {!ended && <Roster game={game} />}
      {game.status === "cancelled" && <Roster game={game} />}
      {game.history && <Timeline history={game.history} />}
    </div>
  );
}

function Results({ game }: { game: PublicGame }) {
  return (
    <>
      <Card>
        <p className="text-4xl" aria-hidden>
          🔪
        </p>
        <Stamp tone="passed">Mission passed</Stamp>
        <Eyebrow>Last one standing</Eyebrow>
        <p className="break-words font-display text-4xl uppercase tracking-wide">{game.winnerName}</p>
        <Dates game={game} />
        <p className="font-hud text-sm text-muted">{game.roster.length} players</p>
      </Card>
      <Card title="Final standings">
        <table className="w-full text-left">
          <thead>
            <tr className="font-hud text-xs uppercase tracking-widest text-muted">
              <th className="w-12 py-2 font-bold">Rank</th>
              <th className="py-2 font-bold">Player</th>
              <th className="py-2 text-right font-bold">Hits</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {game.leaderboard!.map((row) => (
              <tr key={row.displayName}>
                <td className="py-2 font-display text-lg">{row.rank}</td>
                <td className="break-words py-2">
                  {row.displayName}
                  {row.isWinner && (
                    <span className="ml-2 font-hud text-xs font-bold uppercase tracking-widest text-gold">
                      Winner
                    </span>
                  )}
                </td>
                <td className="py-2 text-right font-display text-lg">{row.eliminations}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-muted">Ranked by how long each player survived. Hits are for bragging.</p>
      </Card>
    </>
  );
}

function Dates({ game }: { game: PublicGame }) {
  return (
    <dl className="grid grid-cols-2 gap-2 font-hud text-sm">
      {game.startedAt && (
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Started</dt>
          <dd>
            <LocalTime date={game.startedAt} />
          </dd>
        </div>
      )}
      {game.endedAt && (
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">
            {game.status === "completed" ? "Finished" : "Ended"}
          </dt>
          <dd>
            <LocalTime date={game.endedAt} />
          </dd>
        </div>
      )}
    </dl>
  );
}

function Roster({ game }: { game: PublicGame }) {
  const alive = game.roster.filter((p) => p.status === "active").length;
  const started = game.status !== "setup";
  return (
    <Card title={started ? `Crew (${alive} of ${game.roster.length} alive)` : `Crew (${game.roster.length})`}>
      {game.roster.length === 0 ? (
        <p className="font-hud text-sm text-muted">No players yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {game.roster.map((player) => (
            <li key={player.displayName} className="flex items-center justify-between gap-3 py-2">
              <span className={`break-words ${player.status === "eliminated" ? "text-muted/60 line-through" : ""}`}>
                {player.displayName}
              </span>
              {started && (
                <span
                  className={`font-hud text-xs font-bold uppercase tracking-widest ${player.status === "active" ? "text-alive" : "text-wasted"}`}
                >
                  {player.status === "active" ? "Alive" : "Wasted"}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {game.status === "active" && (
        <>
          <p className="text-sm text-muted">Who got whom stays secret until the job is over.</p>
          <RefreshButton />
        </>
      )}
    </Card>
  );
}

function Timeline({ history }: { history: NonNullable<PublicGame["history"]> }) {
  return (
    <Card title="How it went down">
      {history.length === 0 ? (
        <p className="font-hud text-sm text-muted">Nobody got wasted.</p>
      ) : (
        <ol className="space-y-4">
          {history.map((h) => (
            <li key={h.sequence} className="border-l-4 border-wasted pl-3">
              <p>
                <span className="font-hud text-xs text-muted">#{h.sequence}</span>{" "}
                <strong>{h.assassinName ?? "The Boss"}</strong> wasted <strong>{h.victimName}</strong>
              </p>
              {h.contract && <p className="text-sm text-soft">{h.contract}</p>}
              <p className="text-xs text-muted">
                <LocalTime date={h.eliminatedAt} />
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
