import { describe, expect, it } from "vitest";
import { listHomepageGames } from "@/server/queries/public";
import { cancelGame } from "@/server/services/games";
import { createSetupGame, createStartedGame, expectOk, newViewer, setupTestDb } from "./helpers";

const t = setupTestDb();

describe("homepage lists", () => {
  it("splits active and past games, newest-ended first, and links the viewer to their own games", async () => {
    const setup = await createSetupGame(t.db, { players: 1 });
    const active = await createStartedGame(t.db, 3);
    const firstEnded = await createSetupGame(t.db, { players: 0 });
    expectOk(await cancelGame(t.db, firstEnded.admin, { gameId: firstEnded.gameId }));
    const lastEnded = await createStartedGame(t.db, 3);
    expectOk(await cancelGame(t.db, lastEnded.admin, { gameId: lastEnded.gameId }));

    const visitor = await newViewer(t.db);
    const lists = await listHomepageGames(t.db, visitor);
    const activeIds = lists.active.map((g) => g.id);
    expect(activeIds).toEqual(expect.arrayContaining([setup.gameId, active.gameId]));
    expect(activeIds).not.toContain(firstEnded.gameId);
    const pastIds = lists.past.map((g) => g.id);
    expect(pastIds.indexOf(lastEnded.gameId)).toBeLessThan(pastIds.indexOf(firstEnded.gameId));
    expect([...lists.active, ...lists.past].every((g) => !g.viewerIsPlayer && !g.viewerIsAdmin)).toBe(true);

    const asPlayer = await listHomepageGames(t.db, active.players[0].viewer);
    expect(asPlayer.active.find((g) => g.id === active.gameId)).toMatchObject({
      viewerIsPlayer: true,
      viewerIsAdmin: false,
      playerCount: 3,
    });
    const asAdmin = await listHomepageGames(t.db, setup.admin);
    expect(asAdmin.active.find((g) => g.id === setup.gameId)).toMatchObject({
      viewerIsPlayer: false,
      viewerIsAdmin: true,
    });
  });
});
