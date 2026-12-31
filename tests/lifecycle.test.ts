import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { MAX_PLAYERS } from "@/game/engine";
import { contracts, eliminations, players } from "@/server/db/schema";
import { getMyGame } from "@/server/queries/me";
import { getPublicGame } from "@/server/queries/public";
import { assassinate } from "@/server/services/assassinate";
import { MAX_CONTRACTS } from "@/server/services/common";
import { addContracts, deleteContract, editContract, replaceAssignedContract } from "@/server/services/contracts";
import { cancelGame, startGame } from "@/server/services/games";
import { joinGame, leaveGame, removePlayer } from "@/server/services/players";
import {
  confirmationFor,
  createSetupGame,
  createStartedGame,
  expectOk,
  newSuperAdmin,
  newViewer,
  readChain,
  setupTestDb,
} from "./helpers";

const t = setupTestDb();

describe("full game", () => {
  it("plays from start to a single winner, with inheritance and survival ranking", async () => {
    const game = await createStartedGame(t.db, 5);
    const nameOf = new Map(game.players.map((p) => [p.playerId, p.name]));
    const viewerOf = new Map(game.players.map((p) => [p.playerId, p.viewer]));
    const eliminationOrder: string[] = [];

    for (let round = 0; round < 4; round++) {
      const chain = await readChain(t.db, game.gameId);
      const assassinRow = chain.find((p) => p.status === "active")!;
      const victimRow = chain.find((p) => p.id === assassinRow.targetId)!;

      const confirmation = await confirmationFor(t.db, viewerOf.get(assassinRow.id)!, game.gameId);
      const result = expectOk(await assassinate(t.db, viewerOf.get(assassinRow.id)!, confirmation));
      expect(result.alreadyApplied).toBe(false);
      expect(result.isFinal).toBe(round === 3);
      eliminationOrder.push(victimRow.id);

      const after = await getMyGame(t.db, viewerOf.get(assassinRow.id)!, game.gameId);
      if (round < 3) {
        // The assassin inherits the victim's target and contract.
        expect(after!.assignment).toMatchObject({
          targetId: victimRow.targetId,
          contractId: victimRow.contractId,
        });
      } else {
        expect(after!.assignment).toBeNull();
        expect(after!.me.isWinner).toBe(true);
      }
    }

    const results = await getPublicGame(t.db, await newViewer(t.db), game.gameId);
    expect(results!.status).toBe("completed");
    expect(results!.history).toHaveLength(4);
    expect(results!.leaderboard!.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    // The first player eliminated is ranked last; the last one eliminated is 2nd.
    expect(results!.leaderboard!.slice(1).map((r) => r.displayName)).toEqual(
      [...eliminationOrder].reverse().map((id) => nameOf.get(id)),
    );
    expect(results!.leaderboard!.reduce((sum, r) => sum + r.eliminations, 0)).toBe(4);
    expect(results!.winnerName).toBe(results!.leaderboard![0].displayName);

    const winnerRow = (await readChain(t.db, game.gameId)).find((p) => p.status === "active")!;
    expect(winnerRow).toMatchObject({ targetId: null, contractId: null });
  });
});

describe("starting a game", () => {
  it("requires at least 3 players", async () => {
    const game = await createSetupGame(t.db, { players: 2, contracts: 5 });
    expect(await startGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "too_few_players",
    });
  });

  it("requires at least as many contracts as players", async () => {
    const game = await createSetupGame(t.db, { players: 4, contracts: 3 });
    expect(await startGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "not_enough_contracts",
    });
  });

  it("allows extra contracts and leaves them unassigned", async () => {
    const game = await createSetupGame(t.db, { players: 3, contracts: 6 });
    expectOk(await startGame(t.db, game.admin, { gameId: game.gameId }));
    const chain = await readChain(t.db, game.gameId);
    expect(new Set(chain.map((p) => p.contractId)).size).toBe(3);
  });

  it("cannot start twice", async () => {
    const game = await createStartedGame(t.db, 3);
    expect(await startGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "game_not_in_setup",
    });
  });
});

describe("joining", () => {
  it("returns the existing seat when the same browser joins again", async () => {
    const game = await createSetupGame(t.db, { players: 1 });
    const [p] = game.players;
    const again = expectOk(
      await joinGame(t.db, p.viewer, { inviteCode: game.inviteCode, displayName: "Someone else" }),
    );
    expect(again).toMatchObject({ playerId: p.playerId, alreadyJoined: true });
  });

  it("rejects names that differ only by case or surrounding spaces", async () => {
    const game = await createSetupGame(t.db, { players: 1 });
    const result = await joinGame(t.db, await newViewer(t.db), {
      inviteCode: game.inviteCode,
      displayName: "  player 1 ",
    });
    expect(result).toEqual({ ok: false, error: "name_taken" });
  });

  it("rejects empty and overly long names", async () => {
    const game = await createSetupGame(t.db, { players: 0 });
    for (const displayName of ["   ", "x".repeat(31)]) {
      const result = await joinGame(t.db, await newViewer(t.db), { inviteCode: game.inviteCode, displayName });
      expect(result).toEqual({ ok: false, error: "invalid_name" });
    }
  });

  it("rejects unknown invite codes and joins after the game starts", async () => {
    const game = await createStartedGame(t.db, 3);
    const viewer = await newViewer(t.db);
    expect(await joinGame(t.db, viewer, { inviteCode: "nope", displayName: "X" })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await joinGame(t.db, viewer, { inviteCode: game.inviteCode, displayName: "X" })).toEqual({
      ok: false,
      error: "game_not_in_setup",
    });
  });

  it("keeps a game's own admins out of it, but lets the super admin play", async () => {
    const game = await createSetupGame(t.db, { players: 1 });
    expect(await joinGame(t.db, game.admin, { inviteCode: game.inviteCode, displayName: "Boss" })).toEqual({
      ok: false,
      error: "admin_cannot_play",
    });
    const superAdmin = await newSuperAdmin(t.db);
    expect(expectOk(await joinGame(t.db, superAdmin, { inviteCode: game.inviteCode, displayName: "Kingpin" })))
      .toMatchObject({ gameId: game.gameId, alreadyJoined: false });
  });

  it(`caps a game at ${MAX_PLAYERS} players`, async () => {
    const game = await createSetupGame(t.db, { players: MAX_PLAYERS, contracts: 0 });
    const result = await joinGame(t.db, await newViewer(t.db), {
      inviteCode: game.inviteCode,
      displayName: "One too many",
    });
    expect(result).toEqual({ ok: false, error: "game_full" });
  });

  it("lets players leave and admins remove players during setup only", async () => {
    const game = await createSetupGame(t.db, { players: 4 });
    const [a, b] = game.players;
    expectOk(await leaveGame(t.db, a.viewer, { gameId: game.gameId }));
    expectOk(await removePlayer(t.db, game.admin, { gameId: game.gameId, playerId: b.playerId }));
    const [{ total }] = await t.db
      .select({ total: count() })
      .from(players)
      .where(eq(players.gameId, game.gameId));
    expect(total).toBe(2);

    const started = await createStartedGame(t.db, 3);
    expect(await leaveGame(t.db, started.players[0].viewer, { gameId: started.gameId })).toEqual({
      ok: false,
      error: "game_not_in_setup",
    });
    expect(
      await removePlayer(t.db, started.admin, { gameId: started.gameId, playerId: started.players[0].playerId }),
    ).toEqual({ ok: false, error: "game_not_in_setup" });
  });
});

describe("contracts", () => {
  it("adds one contract per non-empty line", async () => {
    const game = await createSetupGame(t.db, { players: 0, contracts: 0 });
    const result = expectOk(
      await addContracts(t.db, game.admin, { gameId: game.gameId, text: "Say pineapple\n\n  High five \r\nSay pineapple\n" }),
    );
    expect(result.added).toBe(3);
    const rows = await t.db.select().from(contracts).where(eq(contracts.gameId, game.gameId));
    expect(rows.map((r) => r.description).sort()).toEqual(["High five", "Say pineapple", "Say pineapple"]);
  });

  it("rejects empty and overly long contracts", async () => {
    const game = await createSetupGame(t.db, { players: 0, contracts: 0 });
    for (const text of ["", "  \n ", "x".repeat(281)]) {
      expect(await addContracts(t.db, game.admin, { gameId: game.gameId, text })).toEqual({
        ok: false,
        error: "invalid_contract",
      });
    }
  });

  it(`caps the pool at ${MAX_CONTRACTS} contracts`, async () => {
    const game = await createSetupGame(t.db, { players: 0, contracts: MAX_CONTRACTS });
    expect(await addContracts(t.db, game.admin, { gameId: game.gameId, text: "One more" })).toEqual({
      ok: false,
      error: "too_many_contracts",
    });
  });

  it("edits and deletes contracts only within the same game", async () => {
    const game = await createSetupGame(t.db, { players: 0, contracts: 1 });
    const other = await createSetupGame(t.db, { players: 0, contracts: 1 });
    const [mine] = await t.db.select().from(contracts).where(eq(contracts.gameId, game.gameId));
    const [theirs] = await t.db.select().from(contracts).where(eq(contracts.gameId, other.gameId));

    expectOk(await editContract(t.db, game.admin, { gameId: game.gameId, contractId: mine.id, description: "New" }));
    expect(
      await editContract(t.db, game.admin, { gameId: game.gameId, contractId: theirs.id, description: "Hijack" }),
    ).toEqual({ ok: false, error: "not_found" });
    expect(await deleteContract(t.db, game.admin, { gameId: game.gameId, contractId: theirs.id })).toEqual({
      ok: false,
      error: "not_found",
    });
    expectOk(await deleteContract(t.db, game.admin, { gameId: game.gameId, contractId: mine.id }));
  });

  it("locks the pool once the game starts", async () => {
    const game = await createStartedGame(t.db, 3);
    const [c] = await t.db.select().from(contracts).where(eq(contracts.gameId, game.gameId));
    expect(await addContracts(t.db, game.admin, { gameId: game.gameId, text: "Late" })).toEqual({
      ok: false,
      error: "game_not_in_setup",
    });
    expect(
      await editContract(t.db, game.admin, { gameId: game.gameId, contractId: c.id, description: "Changed" }),
    ).toEqual({ ok: false, error: "game_not_in_setup" });
    expect(await deleteContract(t.db, game.admin, { gameId: game.gameId, contractId: c.id })).toEqual({
      ok: false,
      error: "game_not_in_setup",
    });
  });
});

describe("replacing a contract during play", () => {
  it("gives the player the new contract, rejects confirmations of the old one and records the new one", async () => {
    const game = await createStartedGame(t.db, 4);
    const [hunter, bystander] = game.players;
    const before = await confirmationFor(t.db, hunter.viewer, game.gameId);
    const replace = (expectedContractId: string, description: string) =>
      replaceAssignedContract(t.db, game.admin, {
        gameId: game.gameId,
        playerId: hunter.playerId,
        expectedContractId,
        description,
      });

    expect(expectOk(await replace(before.expectedContractId, "  Get a high five  ")).changed).toBe(true);
    const mine = (await getMyGame(t.db, hunter.viewer, game.gameId))!.assignment!;
    expect(mine).toMatchObject({ targetId: before.expectedTargetId, contract: "Get a high five", updatedByBoss: true });
    expect((await getMyGame(t.db, bystander.viewer, game.gameId))!.assignment!.updatedByBoss).toBe(false);
    expect(expectOk(await replace(mine.contractId, "Get a high five")).changed).toBe(false);

    // The hunter's target also gets a new contract, which the hunter will inherit.
    const victimBefore = (await readChain(t.db, game.gameId)).find((p) => p.id === before.expectedTargetId)!;
    expectOk(
      await replaceAssignedContract(t.db, game.admin, {
        gameId: game.gameId,
        playerId: victimBefore.id,
        expectedContractId: victimBefore.contractId!,
        description: "Get a fist bump",
      }),
    );

    expect(await assassinate(t.db, hunter.viewer, before)).toEqual({ ok: false, error: "stale" });
    expectOk(await assassinate(t.db, hunter.viewer, await confirmationFor(t.db, hunter.viewer, game.gameId)));
    const [hit] = await t.db.select().from(eliminations).where(eq(eliminations.gameId, game.gameId));
    expect(hit.contractId).toBe(mine.contractId);
    // An inherited contract wasn't written for the hunter, so it isn't flagged for them.
    expect((await getMyGame(t.db, hunter.viewer, game.gameId))!.assignment).toMatchObject({
      contract: "Get a fist bump",
      updatedByBoss: false,
    });

    // The admin's view is out of date now that the hunter inherited a new contract.
    expect(await replace(mine.contractId, "Too late")).toEqual({ ok: false, error: "assignment_changed" });
    const victim = game.players.find((p) => p.playerId === before.expectedTargetId)!;
    expect(
      await replaceAssignedContract(t.db, game.admin, {
        gameId: game.gameId,
        playerId: victim.playerId,
        expectedContractId: before.expectedContractId,
        description: "Anything",
      }),
    ).toEqual({ ok: false, error: "assignment_changed" });
  });

  it("is limited to admins, active games and valid contracts", async () => {
    const game = await createStartedGame(t.db, 3);
    const [p] = game.players;
    const { expectedContractId } = await confirmationFor(t.db, p.viewer, game.gameId);
    const input = { gameId: game.gameId, playerId: p.playerId, expectedContractId, description: "Wave" };

    for (const viewer of [p.viewer, await newViewer(t.db)]) {
      expect(await replaceAssignedContract(t.db, viewer, input)).toEqual({ ok: false, error: "forbidden" });
    }
    for (const description of ["  ", "x".repeat(281)]) {
      expect(await replaceAssignedContract(t.db, game.admin, { ...input, description })).toEqual({
        ok: false,
        error: "invalid_contract",
      });
    }
    const other = await createStartedGame(t.db, 3);
    expect(
      await replaceAssignedContract(t.db, game.admin, { ...input, playerId: other.players[0].playerId }),
    ).toEqual({ ok: false, error: "not_found" });

    expectOk(await cancelGame(t.db, game.admin, { gameId: game.gameId }));
    expect(await replaceAssignedContract(t.db, game.admin, input)).toEqual({
      ok: false,
      error: "game_not_active",
    });
  });
});

describe("cancelling", () => {
  it("ends an active game with no winner, keeps history and clears unfinished assignments", async () => {
    const game = await createStartedGame(t.db, 4);
    const [first] = game.players;
    expectOk(await assassinate(t.db, first.viewer, await confirmationFor(t.db, first.viewer, game.gameId)));

    const pending = await confirmationFor(t.db, first.viewer, game.gameId);
    expectOk(await cancelGame(t.db, game.admin, { gameId: game.gameId }));

    const chain = await readChain(t.db, game.gameId);
    expect(chain.every((p) => p.targetId === null && p.contractId === null)).toBe(true);
    expect(await assassinate(t.db, first.viewer, pending)).toEqual({ ok: false, error: "game_not_active" });

    const results = await getPublicGame(t.db, await newViewer(t.db), game.gameId);
    expect(results).toMatchObject({ status: "cancelled", winnerName: null, leaderboard: null });
    expect(results!.history).toHaveLength(1);
    expect(results!.endedAt).not.toBeNull();
  });

  it("can cancel during setup but not after the game has ended", async () => {
    const game = await createSetupGame(t.db, { players: 3 });
    expectOk(await cancelGame(t.db, game.admin, { gameId: game.gameId }));
    expect(await cancelGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "game_already_ended",
    });

    const finished = await createStartedGame(t.db, 3);
    for (let i = 0; i < 2; i++) {
      const chain = await readChain(t.db, finished.gameId);
      const assassinId = chain.find((p) => p.status === "active")!.id;
      const viewer = finished.players.find((p) => p.playerId === assassinId)!.viewer;
      expectOk(await assassinate(t.db, viewer, await confirmationFor(t.db, viewer, finished.gameId)));
    }
    expect(await cancelGame(t.db, finished.admin, { gameId: finished.gameId })).toEqual({
      ok: false,
      error: "game_already_ended",
    });
    const [{ total }] = await t.db
      .select({ total: count() })
      .from(eliminations)
      .where(eq(eliminations.gameId, finished.gameId));
    expect(total).toBe(2);
  });
});
