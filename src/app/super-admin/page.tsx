import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { listAllGames, type SuperAdminGameListItem } from "@/server/queries/admin";
import { getViewer } from "@/server/session";
import { BustedBadge, Card, Eyebrow, StatusBadge } from "../ui/card";
import { Loading } from "../ui/loading";
import { LocalTime } from "../ui/local-time";
import { buttonStyles } from "../ui/styles";
import { signOutAction } from "./actions";
import { AdminLinkForm, DeleteGameForm, SignInForm } from "./super-admin-forms";

export const metadata: Metadata = { title: "Kingpin · Assassin", robots: { index: false } };

const GROUPS = [
  { status: "active", title: "Live" },
  { status: "setup", title: "Recruiting" },
  { status: "completed", title: "Mission passed" },
  { status: "cancelled", title: "Mission failed" },
] as const;

export default function SuperAdminPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SuperAdminContent />
    </Suspense>
  );
}

async function SuperAdminContent() {
  const games = await listAllGames(getDb(), await getViewer());

  if (!games) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Eyebrow>Kingpin</Eyebrow>
          <h1 className="font-display text-3xl uppercase tracking-wide">Super admin</h1>
        </div>
        <Card>
          <p className="text-sm text-soft">
            For the site owner. Enter the code from the server settings to manage every game.
          </p>
          <SignInForm />
        </Card>
      </div>
    );
  }

  const live = games.filter((g) => !g.deletedAt);
  const busted = games.filter((g) => g.deletedAt);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Eyebrow>Kingpin</Eyebrow>
          <h1 className="font-display text-3xl uppercase tracking-wide">Every job</h1>
        </div>
        <form action={signOutAction}>
          <button type="submit" className={buttonStyles.small}>
            Sign out
          </button>
        </form>
      </div>
      <p className="text-sm text-soft">
        You can manage any game, but targets and contracts in play stay secret, even from the Kingpin.
      </p>

      {live.length === 0 && (
        <Card>
          <p className="font-hud text-sm text-muted">No games yet.</p>
        </Card>
      )}
      {GROUPS.map(({ status, title }) => {
        const group = live.filter((g) => g.status === status);
        if (group.length === 0) return null;
        return (
          <section key={status} className="space-y-3">
            <h2 className="font-display text-2xl uppercase tracking-wide">
              {title} <span className="font-hud text-sm text-muted">({group.length})</span>
            </h2>
            <ul className="space-y-3">
              {group.map((game) => (
                <GameRow key={game.id} game={game} />
              ))}
            </ul>
          </section>
        );
      })}

      {busted.length > 0 && (
        <details className="rounded-xl border border-line bg-card/90 p-4">
          <summary className="cursor-pointer font-display text-xl uppercase tracking-wide">
            Busted <span className="font-hud text-sm text-muted">({busted.length})</span>
          </summary>
          <p className="mt-2 text-sm text-muted">Deleted games are hidden from everyone else. Their data is kept.</p>
          <ul className="mt-3 space-y-3">
            {busted.map((game) => (
              <GameRow key={game.id} game={game} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function GameRow({ game }: { game: SuperAdminGameListItem }) {
  const canHandOff = !game.deletedAt && (game.status === "setup" || game.status === "active");
  return (
    <li className="space-y-3 rounded-xl border border-line bg-card/90 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-display text-lg uppercase tracking-wide">{game.name}</p>
          <p className="font-hud text-xs text-muted">
            {game.playerCount} {game.playerCount === 1 ? "player" : "players"} · created{" "}
            <LocalTime date={game.createdAt} />
          </p>
        </div>
        {game.deletedAt ? <BustedBadge /> : <StatusBadge status={game.status} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/g/${game.id}/admin`} className={buttonStyles.small}>
          Manage
        </Link>
        {!game.deletedAt && <DeleteGameForm gameId={game.id} gameName={game.name} />}
      </div>
      {canHandOff && <AdminLinkForm gameId={game.id} gameName={game.name} />}
    </li>
  );
}
