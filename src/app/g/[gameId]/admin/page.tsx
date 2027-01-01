import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/game/engine";
import { getDb } from "@/server/db/client";
import { getAdminGame, type AdminGame } from "@/server/queries/admin";
import { requestOrigin } from "@/server/request-origin";
import { getViewer } from "@/server/session";
import { BustedBadge, Card, Eyebrow, StatusBadge } from "../../../ui/card";
import { buttonStyles } from "../../../ui/styles";
import { Loading } from "../../../ui/loading";
import { RefreshButton } from "../../../ui/refresh-button";
import { ShareLink } from "../../../ui/share-link";
import {
  AddContractsForm,
  AssignmentItem,
  CancelGameForm,
  ContractItem,
  RemovePlayerButton,
  StartGameForm,
} from "./admin-forms";

export default function AdminPage({ params }: PageProps<"/g/[gameId]/admin">) {
  return (
    <Suspense fallback={<Loading />}>
      <AdminContent params={params} />
    </Suspense>
  );
}

async function AdminContent({ params }: { params: PageProps<"/g/[gameId]/admin">["params"] }) {
  const { gameId } = await params;
  const viewer = await getViewer();
  const game = await getAdminGame(getDb(), viewer, gameId);
  if (!game) notFound();

  return (
    <div className="space-y-6">
      {viewer.isSuperAdmin && (
        <Link href="/super-admin" className="font-hud text-sm text-accent underline">
          ← All games
        </Link>
      )}
      <div className="space-y-2">
        <Eyebrow>Boss (admin)</Eyebrow>
        <h1 className="break-words font-display text-3xl uppercase tracking-wide">{game.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={game.status} />
          {game.deletedAt && (
            <BustedBadge />
          )}
        </div>
      </div>
      {game.status === "setup" && <SetupDashboard game={game} origin={await requestOrigin()} />}
      {game.status === "active" && <ActiveDashboard game={game} />}
      {(game.status === "completed" || game.status === "cancelled") && (
        <Card>
          <p className="text-soft">This game has ended.</p>
          <Link href={`/g/${game.id}`} className={buttonStyles.secondary}>
            View results
          </Link>
        </Card>
      )}
    </div>
  );
}

function SetupDashboard({ game, origin }: { game: AdminGame; origin: string }) {
  const contracts = game.contracts ?? [];
  const inviteUrl = `${origin}/join/${game.inviteCode}`;
  const enoughPlayers = game.players.length >= MIN_PLAYERS;
  const enoughContracts = contracts.length >= game.players.length && contracts.length > 0;

  return (
    <>
      <Card title="Invite your crew">
        <p className="text-sm text-soft">
          Send this link to your friends. Only you can see it. As the Boss you run the game, so you
          can&apos;t join it yourself.
        </p>
        <ShareLink url={inviteUrl} shareTitle={`Join ${game.name}`} />
      </Card>

      <Card title="Start the game">
        <ul className="space-y-1 text-sm">
          <Requirement met={enoughPlayers}>
            At least {MIN_PLAYERS} players ({game.players.length} joined)
          </Requirement>
          <Requirement met={enoughContracts}>
            At least as many contracts as players ({contracts.length} for {game.players.length})
          </Requirement>
        </ul>
        <StartGameForm gameId={game.id} ready={enoughPlayers && enoughContracts} />
      </Card>

      <Card title={`Players (${game.players.length}/${MAX_PLAYERS})`}>
        {game.players.length === 0 ? (
          <p className="font-hud text-sm text-muted">No players yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {game.players.map((player) => (
              <li key={player.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{player.displayName}</span>
                <RemovePlayerButton gameId={game.id} player={player} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={`Contracts (${contracts.length})`}>
        <p className="text-sm text-soft">
          Each player gets a different contract, so write at least one per player. Contracts are locked
          when the game starts.
        </p>
        <AddContractsForm gameId={game.id} />
        {contracts.length > 0 && (
          <ul className="divide-y divide-line">
            {contracts.map((contract) => (
              // Keyed on the text too, so the edit panel closes after a successful save.
              <ContractItem key={`${contract.id}:${contract.description}`} gameId={game.id} contract={contract} />
            ))}
          </ul>
        )}
      </Card>

      <CancelGameForm
        gameId={game.id}
        label="Cancel game"
        confirmMessage="Cancel this game? It can't be restarted."
      />
    </>
  );
}

function ActiveDashboard({ game }: { game: AdminGame }) {
  const active = game.players.filter((p) => p.status === "active").length;
  return (
    <>
      <Card>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div>
            <p className="font-display text-4xl">{active}</p>
            <p className="font-hud text-xs uppercase tracking-widest text-muted">Still alive</p>
          </div>
          <div>
            <p className="font-display text-4xl text-wasted">{game.players.length - active}</p>
            <p className="font-hud text-xs uppercase tracking-widest text-muted">Wasted</p>
          </div>
        </div>
      </Card>
      <Card title="Crew">
        <ul className="divide-y divide-line">
          {game.players.map((player) => (
            <li key={player.id} className="flex items-center justify-between gap-3 py-2">
              <span className={player.status === "eliminated" ? "text-muted/60 line-through" : ""}>
                {player.displayName}
              </span>
              <span
                className={`font-hud text-xs font-bold uppercase tracking-widest ${player.status === "active" ? "text-alive" : "text-wasted"}`}
              >
                {player.status === "active" ? "Alive" : "Wasted"}
              </span>
            </li>
          ))}
        </ul>
        <RefreshButton />
      </Card>
      <AssignmentsCard game={game} />
      <CancelGameForm
        gameId={game.id}
        label="End game"
        confirmMessage="End the game now? It will be cancelled with no winner."
      />
    </>
  );
}

function AssignmentsCard({ game }: { game: AdminGame }) {
  if (game.viewerIsPlayer) {
    return (
      <Card title="Assignments">
        <p className="text-sm text-soft">
          You&apos;re also playing in this game, so you can&apos;t see or change anyone&apos;s assignment.
        </p>
      </Card>
    );
  }
  const assignments = game.assignments ?? [];
  const hunterOf = new Map(assignments.map((a) => [a.targetId, a]));
  return (
    <Card title="Assignments">
      <details>
        <summary className={`${buttonStyles.secondary} cursor-pointer list-none`}>
          Show assignments ({assignments.length})
        </summary>
        <p className="mt-3 text-sm text-soft">
          Secret. Edit a contract that&apos;s too hard; the player sees the new one when they refresh.
          Eliminate a player who was exposed or guessed their assassin wrong; their hunter takes over
          their target with a new contract you write.
        </p>
        <ul className="divide-y divide-line">
          {assignments.map((assignment) => (
            // Keyed on the assignment too, so open panels close after a successful save.
            <AssignmentItem
              key={`${assignment.playerId}:${assignment.targetId}:${assignment.contractId}`}
              gameId={game.id}
              assignment={assignment}
              hunter={hunterOf.get(assignment.playerId)!}
            />
          ))}
        </ul>
      </details>
    </Card>
  );
}

function Requirement({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <li className={`font-hud ${met ? "text-alive" : "text-muted"}`}>
      {met ? "✓" : "○"} {children}
    </li>
  );
}
