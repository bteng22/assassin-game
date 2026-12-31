import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBrowser, resolveViewer, signInSuperAdmin, signOutSuperAdmin } from "@/server/auth";
import { games, players } from "@/server/db/schema";
import { getAdminGame, listAllGames } from "@/server/queries/admin";
import { getPublicGame, listHomepageGames } from "@/server/queries/public";
import { addContracts } from "@/server/services/contracts";
import {
  cancelGame,
  claimAdmin,
  createAdminClaimLink,
  deleteGame,
  startGame,
} from "@/server/services/games";
import { joinGame, removePlayer } from "@/server/services/players";
import {
  SUPER_CODE,
  createSetupGame,
  createStartedGame,
  expectOk,
  newSuperAdmin,
  newViewer,
  setupTestDb,
} from "./helpers";

const t = setupTestDb();

describe("game admin permissions", () => {
  it("rejects admin actions from players and strangers", async () => {
    const game = await createSetupGame(t.db, { players: 3 });
    const { gameId } = game;
    for (const viewer of [game.players[0].viewer, await newViewer(t.db)]) {
      expect(await startGame(t.db, viewer, { gameId })).toEqual({ ok: false, error: "forbidden" });
      expect(await cancelGame(t.db, viewer, { gameId })).toEqual({ ok: false, error: "forbidden" });
      expect(await addContracts(t.db, viewer, { gameId, text: "x" })).toEqual({ ok: false, error: "forbidden" });
      expect(await removePlayer(t.db, viewer, { gameId, playerId: game.players[1].playerId })).toEqual({
        ok: false,
        error: "forbidden",
      });
      expect(await getAdminGame(t.db, viewer, gameId)).toBeNull();
    }
  });

  it("gives an admin no rights over other games", async () => {
    const mine = await createSetupGame(t.db, { players: 3 });
    const theirs = await createSetupGame(t.db, { players: 3 });
    expect(await startGame(t.db, mine.admin, { gameId: theirs.gameId })).toEqual({
      ok: false,
      error: "forbidden",
    });
  });
});

describe("super admin", () => {
  it("signs in only with the configured code", async () => {
    const { browserId, token } = await createBrowser(t.db);
    expect(await signInSuperAdmin(t.db, browserId, "wrong", SUPER_CODE)).toBe(false);
    expect(await signInSuperAdmin(t.db, browserId, SUPER_CODE, undefined)).toBe(false);
    expect(await signInSuperAdmin(t.db, browserId, "", "")).toBe(false);
    expect((await resolveViewer(t.db, token, SUPER_CODE)).isSuperAdmin).toBe(false);
  });

  it("is signed out everywhere when the code changes", async () => {
    const { browserId, token } = await createBrowser(t.db);
    expect(await signInSuperAdmin(t.db, browserId, SUPER_CODE, SUPER_CODE)).toBe(true);
    expect((await resolveViewer(t.db, token, SUPER_CODE)).isSuperAdmin).toBe(true);
    expect((await resolveViewer(t.db, token, "a-new-code"))).toEqual({ browserId, isSuperAdmin: false });
    expect((await resolveViewer(t.db, token, undefined)).isSuperAdmin).toBe(false);
  });

  it("can sign out", async () => {
    const { browserId, token } = await createBrowser(t.db);
    expect(await signInSuperAdmin(t.db, browserId, SUPER_CODE, SUPER_CODE)).toBe(true);
    await signOutSuperAdmin(t.db, browserId);
    expect((await resolveViewer(t.db, token, SUPER_CODE)).isSuperAdmin).toBe(false);
  });

  it("can manage any game", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createSetupGame(t.db, { players: 4 });
    expectOk(await addContracts(t.db, superAdmin, { gameId: game.gameId, text: "Extra" }));
    expectOk(await removePlayer(t.db, superAdmin, { gameId: game.gameId, playerId: game.players[3].playerId }));
    expectOk(await startGame(t.db, superAdmin, { gameId: game.gameId }));
    expect(await getAdminGame(t.db, superAdmin, game.gameId)).not.toBeNull();
    expectOk(await cancelGame(t.db, superAdmin, { gameId: game.gameId }));
  });

  it("issues one-time admin links that replace each other", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createSetupGame(t.db, { players: 3 });
    const newAdmin = await newViewer(t.db);

    expect(await createAdminClaimLink(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "forbidden",
    });
    const { token: oldToken } = expectOk(await createAdminClaimLink(t.db, superAdmin, { gameId: game.gameId }));
    const { token } = expectOk(await createAdminClaimLink(t.db, superAdmin, { gameId: game.gameId }));

    expect(await claimAdmin(t.db, newAdmin, { gameId: game.gameId, token: oldToken })).toEqual({
      ok: false,
      error: "invalid_token",
    });
    expectOk(await claimAdmin(t.db, newAdmin, { gameId: game.gameId, token }));
    expect(await claimAdmin(t.db, await newViewer(t.db), { gameId: game.gameId, token })).toEqual({
      ok: false,
      error: "invalid_token",
    });

    expectOk(await startGame(t.db, newAdmin, { gameId: game.gameId }));
  });

  it("refuses an admin link to a player in that game, leaving the link usable", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createSetupGame(t.db, { players: 3 });
    const { token } = expectOk(await createAdminClaimLink(t.db, superAdmin, { gameId: game.gameId }));
    expect(await claimAdmin(t.db, game.players[0].viewer, { gameId: game.gameId, token })).toEqual({
      ok: false,
      error: "admin_cannot_play",
    });
    expect(await getAdminGame(t.db, game.players[0].viewer, game.gameId)).toBeNull();
    expectOk(await claimAdmin(t.db, await newViewer(t.db), { gameId: game.gameId, token }));
  });

  it("does not issue admin links for ended games", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createSetupGame(t.db, { players: 3 });
    const { token } = expectOk(await createAdminClaimLink(t.db, superAdmin, { gameId: game.gameId }));
    expectOk(await cancelGame(t.db, game.admin, { gameId: game.gameId }));
    expect(await createAdminClaimLink(t.db, superAdmin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "game_already_ended",
    });
    expect(await claimAdmin(t.db, await newViewer(t.db), { gameId: game.gameId, token })).toEqual({
      ok: false,
      error: "game_already_ended",
    });
  });

  it("deletes by hiding the game, cancelling it and keeping its data", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createStartedGame(t.db, 3);
    const visitor = await newViewer(t.db);

    expect(await deleteGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "forbidden",
    });
    expectOk(await deleteGame(t.db, superAdmin, { gameId: game.gameId }));
    expectOk(await deleteGame(t.db, superAdmin, { gameId: game.gameId }));

    const [row] = await t.db.select().from(games).where(eq(games.id, game.gameId));
    expect(row.status).toBe("cancelled");
    expect(row.deletedAt).not.toBeNull();
    expect(await t.db.select().from(players).where(eq(players.gameId, game.gameId))).toHaveLength(3);

    const homepage = await listHomepageGames(t.db, visitor);
    expect([...homepage.active, ...homepage.past].some((g) => g.id === game.gameId)).toBe(false);
    expect(await getPublicGame(t.db, visitor, game.gameId)).toBeNull();
    expect(await getAdminGame(t.db, game.admin, game.gameId)).toBeNull();
    expect(await cancelGame(t.db, game.admin, { gameId: game.gameId })).toEqual({
      ok: false,
      error: "not_found",
    });

    expect(await getPublicGame(t.db, superAdmin, game.gameId)).not.toBeNull();
    expect((await listAllGames(t.db, superAdmin))!.find((g) => g.id === game.gameId)).toMatchObject({
      deletedAt: expect.any(Date),
      playerCount: 3,
    });
    expect(await listAllGames(t.db, visitor)).toBeNull();
  });

  it("blocks joining a deleted game", async () => {
    const superAdmin = await newSuperAdmin(t.db);
    const game = await createSetupGame(t.db, { players: 1 });
    expectOk(await deleteGame(t.db, superAdmin, { gameId: game.gameId }));
    expect(
      await joinGame(t.db, await newViewer(t.db), { inviteCode: game.inviteCode, displayName: "Late" }),
    ).toEqual({ ok: false, error: "not_found" });
  });
});
