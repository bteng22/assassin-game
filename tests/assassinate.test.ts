import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { findInvariantViolations } from "@/game/engine";
import { eliminations, games } from "@/server/db/schema";
import { getMyGame } from "@/server/queries/me";
import { assassinate } from "@/server/services/assassinate";
import {
  confirmationFor,
  createStartedGame,
  expectOk,
  newViewer,
  readChain,
  setupTestDb,
  type TestGame,
} from "./helpers";

const t = setupTestDb();

/** Returns three consecutive players in the chain: a targets b, b targets c. */
async function consecutive(game: TestGame) {
  const chain = await readChain(t.db, game.gameId);
  const byId = new Map(chain.map((p) => [p.id, p]));
  const viewerOf = (id: string) => game.players.find((p) => p.playerId === id)!.viewer;
  const a = chain.find((p) => p.status === "active")!;
  const b = byId.get(a.targetId!)!;
  const c = byId.get(b.targetId!)!;
  return {
    a: { ...a, viewer: viewerOf(a.id) },
    b: { ...b, viewer: viewerOf(b.id) },
    c: { ...c, viewer: viewerOf(c.id) },
  };
}

async function eliminationCount(gameId: string): Promise<number> {
  const [{ total }] = await t.db
    .select({ total: count() })
    .from(eliminations)
    .where(eq(eliminations.gameId, gameId));
  return total;
}

describe("repeated and stale submissions", () => {
  it("returns the original result for a retry and records one elimination", async () => {
    const game = await createStartedGame(t.db, 4);
    const { a } = await consecutive(game);
    const confirmation = await confirmationFor(t.db, a.viewer, game.gameId);

    expect(expectOk(await assassinate(t.db, a.viewer, confirmation)).alreadyApplied).toBe(false);
    const before = await getMyGame(t.db, a.viewer, game.gameId);
    expect(expectOk(await assassinate(t.db, a.viewer, confirmation))).toMatchObject({
      alreadyApplied: true,
      isFinal: false,
    });
    expect(await getMyGame(t.db, a.viewer, game.gameId)).toEqual(before);
    expect(await eliminationCount(game.gameId)).toBe(1);
  });

  it("treats a double tap fired at the same time as one elimination", async () => {
    const game = await createStartedGame(t.db, 4);
    const { a } = await consecutive(game);
    const confirmation = await confirmationFor(t.db, a.viewer, game.gameId);
    const results = await Promise.all([
      assassinate(t.db, a.viewer, confirmation),
      assassinate(t.db, a.viewer, confirmation),
    ]);
    expect(results.map((r) => expectOk(r).alreadyApplied).sort()).toEqual([false, true]);
    expect(await eliminationCount(game.gameId)).toBe(1);
  });

  it("reports the final elimination on retry", async () => {
    const game = await createStartedGame(t.db, 3);
    const { a } = await consecutive(game);
    expectOk(await assassinate(t.db, a.viewer, await confirmationFor(t.db, a.viewer, game.gameId)));
    const last = await confirmationFor(t.db, a.viewer, game.gameId);
    expect(expectOk(await assassinate(t.db, a.viewer, last)).isFinal).toBe(true);
    expect(expectOk(await assassinate(t.db, a.viewer, last))).toMatchObject({
      alreadyApplied: true,
      isFinal: true,
    });
  });

  it("rejects a confirmation that does not match the current assignment", async () => {
    const game = await createStartedGame(t.db, 4);
    const { a, b, c } = await consecutive(game);
    const stale = [
      { gameId: game.gameId, expectedTargetId: c.id, expectedContractId: a.contractId! },
      { gameId: game.gameId, expectedTargetId: b.id, expectedContractId: b.contractId! },
      { gameId: game.gameId, expectedTargetId: "not-a-uuid", expectedContractId: a.contractId! },
    ];
    for (const confirmation of stale) {
      expect(await assassinate(t.db, a.viewer, confirmation)).toEqual({ ok: false, error: "stale" });
    }
    expect(await eliminationCount(game.gameId)).toBe(0);
  });
});

describe("who can assassinate", () => {
  it("rejects an eliminated player", async () => {
    const game = await createStartedGame(t.db, 4);
    const { a, b } = await consecutive(game);
    const bConfirmation = await confirmationFor(t.db, b.viewer, game.gameId);
    expectOk(await assassinate(t.db, a.viewer, await confirmationFor(t.db, a.viewer, game.gameId)));
    expect(await assassinate(t.db, b.viewer, bConfirmation)).toEqual({ ok: false, error: "not_active" });
  });

  it("rejects someone without a seat and unknown games", async () => {
    const game = await createStartedGame(t.db, 3);
    const { a } = await consecutive(game);
    const confirmation = await confirmationFor(t.db, a.viewer, game.gameId);
    const outsider = await newViewer(t.db);
    expect(await assassinate(t.db, outsider, confirmation)).toEqual({ ok: false, error: "not_a_player" });
    expect(await assassinate(t.db, game.admin, confirmation)).toEqual({ ok: false, error: "not_a_player" });
    expect(
      await assassinate(t.db, a.viewer, { ...confirmation, gameId: "00000000-0000-4000-8000-000000000000" }),
    ).toEqual({ ok: false, error: "not_found" });
  });

  it("rejects new assassinations once the game is over", async () => {
    const game = await createStartedGame(t.db, 3);
    const { a, b, c } = await consecutive(game);
    const bConfirmation = await confirmationFor(t.db, b.viewer, game.gameId);
    // a eliminates b, then c, and wins.
    expectOk(await assassinate(t.db, a.viewer, await confirmationFor(t.db, a.viewer, game.gameId)));
    expectOk(await assassinate(t.db, a.viewer, await confirmationFor(t.db, a.viewer, game.gameId)));
    const [row] = await t.db.select().from(games).where(eq(games.id, game.gameId));
    expect(row).toMatchObject({ status: "completed", winnerPlayerId: a.id });
    expect(await assassinate(t.db, b.viewer, bConfirmation)).toEqual({ ok: false, error: "game_not_active" });
    expect(await getMyGame(t.db, c.viewer, game.gameId)).toMatchObject({
      assignment: null,
      me: { status: "eliminated" },
    });
  });
});

describe("concurrent submissions", () => {
  it("resolves a race between neighbours in commit order", async () => {
    for (let run = 0; run < 20; run++) {
      const game = await createStartedGame(t.db, 5);
      const { a, b, c } = await consecutive(game);
      const aConfirmation = await confirmationFor(t.db, a.viewer, game.gameId);
      const bConfirmation = await confirmationFor(t.db, b.viewer, game.gameId);

      const [aResult, bResult] = await Promise.all([
        assassinate(t.db, a.viewer, aConfirmation),
        assassinate(t.db, b.viewer, bConfirmation),
      ]);

      // a always succeeds. If a went first, b was already eliminated. If b went first, b
      // eliminated c and a then inherits b's updated assignment.
      expect(aResult.ok).toBe(true);
      const chain = await readChain(t.db, game.gameId);
      const aAfter = chain.find((p) => p.id === a.id)!;
      if (bResult.ok) {
        expect(aAfter).toMatchObject({ targetId: c.targetId, contractId: c.contractId });
      } else {
        expect(bResult.error).toBe("not_active");
        expect(aAfter).toMatchObject({ targetId: c.id, contractId: b.contractId });
      }
      expect(findInvariantViolations(chain)).toEqual([]);
    }
  });

  it("keeps the chain valid when every player submits at once, round after round", async () => {
    const playerCount = 12;
    const game = await createStartedGame(t.db, playerCount);

    for (let round = 0; round < playerCount; round++) {
      const [row] = await t.db.select({ status: games.status }).from(games).where(eq(games.id, game.gameId));
      if (row.status === "completed") break;

      const submissions = [];
      for (const p of game.players) {
        const mine = await getMyGame(t.db, p.viewer, game.gameId);
        if (!mine?.assignment) continue;
        submissions.push(
          assassinate(t.db, p.viewer, {
            gameId: game.gameId,
            expectedTargetId: mine.assignment.targetId,
            expectedContractId: mine.assignment.contractId,
          }),
        );
      }
      const results = await Promise.all(submissions);
      for (const r of results) {
        if (!r.ok) expect(["not_active", "game_not_active"]).toContain(r.error);
      }
      expect(results.some((r) => r.ok)).toBe(true);
      expect(findInvariantViolations(await readChain(t.db, game.gameId))).toEqual([]);
    }

    const [final] = await t.db.select().from(games).where(eq(games.id, game.gameId));
    expect(final.status).toBe("completed");
    expect(await eliminationCount(game.gameId)).toBe(playerCount - 1);
  });
});
