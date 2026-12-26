import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { contracts } from "@/server/db/schema";
import { getAdminGame } from "@/server/queries/admin";
import { getMyGame } from "@/server/queries/me";
import { getJoinInfo, getPublicGame, listHomepageGames } from "@/server/queries/public";
import { assassinate } from "@/server/services/assassinate";
import { cancelGame } from "@/server/services/games";
import {
  confirmationFor,
  createStartedGame,
  expectOk,
  newSuperAdmin,
  newViewer,
  readChain,
  setupTestDb,
} from "./helpers";

const t = setupTestDb();

const FORBIDDEN_KEYS = ["targetId", "targetPlayerId", "contractId", "inviteCode", "adminClaimTokenHash", "tokenHash"];

function keysOf(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, found));
  else if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [key, v] of Object.entries(value)) {
      found.add(key);
      keysOf(v, found);
    }
  }
  return found;
}

function expectNoSecrets(value: unknown, secretTexts: string[]) {
  const keys = keysOf(value);
  for (const key of FORBIDDEN_KEYS) expect(keys.has(key), `unexpected key "${key}"`).toBe(false);
  const json = JSON.stringify(value);
  for (const text of secretTexts) expect(json.includes(text), `leaked "${text}"`).toBe(false);
}

async function contractTexts(gameId: string): Promise<string[]> {
  const rows = await t.db.select().from(contracts).where(eq(contracts.gameId, gameId));
  return rows.map((r) => r.description);
}

describe("privacy during an active game", () => {
  it("never exposes assignments, contracts or invite codes on public and admin views", async () => {
    const game = await createStartedGame(t.db, 5);
    const [first] = game.players;
    expectOk(await assassinate(t.db, first.viewer, await confirmationFor(t.db, first.viewer, game.gameId)));
    const secrets = await contractTexts(game.gameId);
    const superAdmin = await newSuperAdmin(t.db);

    for (const viewer of [await newViewer(t.db), first.viewer, game.admin, superAdmin]) {
      const publicGame = await getPublicGame(t.db, viewer, game.gameId);
      expect(publicGame!.history).toBeNull();
      expect(publicGame!.leaderboard).toBeNull();
      expectNoSecrets(publicGame, secrets);
      expectNoSecrets(await listHomepageGames(t.db, viewer), secrets);
      expectNoSecrets(await getJoinInfo(t.db, viewer, game.inviteCode), secrets);
    }
    for (const admin of [game.admin, superAdmin]) {
      const adminGame = await getAdminGame(t.db, admin, game.gameId);
      expect(adminGame!.contracts).toBeNull();
      // The invite code is the admin's to share, but it is cleared once the game starts.
      const { inviteCode, ...rest } = adminGame!;
      expect(inviteCode).toBeNull();
      expectNoSecrets(rest, secrets);
    }
  });

  it("shows each player only their own assignment", async () => {
    const game = await createStartedGame(t.db, 5);
    const chain = await readChain(t.db, game.gameId);
    const descriptionOf = new Map(
      (await t.db.select().from(contracts).where(eq(contracts.gameId, game.gameId))).map((c) => [
        c.id,
        c.description,
      ]),
    );

    for (const p of game.players) {
      const row = chain.find((c) => c.id === p.playerId)!;
      const mine = await getMyGame(t.db, p.viewer, game.gameId);
      expect(mine!.assignment).toMatchObject({ targetId: row.targetId, contractId: row.contractId });
      const others = [...descriptionOf.entries()].filter(([id]) => id !== row.contractId).map(([, d]) => d);
      const json = JSON.stringify(mine);
      for (const text of others) expect(json.includes(text)).toBe(false);
    }
    expect(await getMyGame(t.db, game.admin, game.gameId)).toBeNull();
    expect(await getMyGame(t.db, await newSuperAdmin(t.db), game.gameId)).toBeNull();
  });

  it("tells an eliminated player who got them, without revealing the assassin's new assignment", async () => {
    const game = await createStartedGame(t.db, 4);
    const chain = await readChain(t.db, game.gameId);
    const a = chain[0];
    const victim = game.players.find((p) => p.playerId === a.targetId)!;
    const victimRow = chain.find((c) => c.id === victim.playerId)!;
    const assassinViewer = game.players.find((p) => p.playerId === a.id)!.viewer;

    expectOk(await assassinate(t.db, assassinViewer, await confirmationFor(t.db, assassinViewer, game.gameId)));
    const view = await getMyGame(t.db, victim.viewer, game.gameId);
    expect(view!.me.status).toBe("eliminated");
    expect(view!.assignment).toBeNull();
    expect(view!.eliminatedBy?.assassinName).toBe(game.players.find((p) => p.playerId === a.id)!.name);
    // The victim's former contract is now the assassin's; it must not be echoed back.
    const [inherited] = await t.db.select().from(contracts).where(eq(contracts.id, victimRow.contractId!));
    expect(JSON.stringify(view).includes(inherited.description)).toBe(false);
  });
});

describe("privacy after the game ends", () => {
  it("reveals completed contracts but never the unfinished ones of a cancelled game", async () => {
    const game = await createStartedGame(t.db, 5);
    const [first] = game.players;
    const confirmation = await confirmationFor(t.db, first.viewer, game.gameId);
    expectOk(await assassinate(t.db, first.viewer, confirmation));
    expectOk(await cancelGame(t.db, game.admin, { gameId: game.gameId }));

    const [completed] = await t.db
      .select()
      .from(contracts)
      .where(eq(contracts.id, confirmation.expectedContractId));
    const unfinished = (await contractTexts(game.gameId)).filter((text) => text !== completed.description);

    const publicGame = await getPublicGame(t.db, await newViewer(t.db), game.gameId);
    expect(publicGame!.history!.map((h) => h.contract)).toEqual([completed.description]);
    expectNoSecrets(publicGame, unfinished);
    for (const p of game.players) {
      expect((await getMyGame(t.db, p.viewer, game.gameId))!.assignment).toBeNull();
    }
  });
});
