import { Client, type Pool } from "pg";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect } from "vitest";
import { createBrowser, resolveViewer, signInSuperAdmin, type Viewer } from "@/server/auth";
import { createDb, type Db } from "@/server/db/client";
import { games, players } from "@/server/db/schema";
import type { Result } from "@/server/services/common";
import { addContracts } from "@/server/services/contracts";
import { createGame, startGame } from "@/server/services/games";
import { joinGame } from "@/server/services/players";
import { getMyGame } from "@/server/queries/me";
import { TEMPLATE_DB, TEST_DB_PREFIX, adminUrl, databaseUrl } from "./db-urls";

export const SUPER_CODE = "test-super-admin-code-that-is-long-and-random";

/** Gives the test file its own database, copied from the migrated template. */
export function setupTestDb(): { db: Db } {
  const ctx = {} as { db: Db; pool: Pool; name: string };

  beforeAll(async () => {
    ctx.name = `${TEST_DB_PREFIX}${Math.random().toString(36).slice(2, 10)}`;
    const admin = new Client({ connectionString: adminUrl() });
    await admin.connect();
    try {
      // Concurrent copies of one template can briefly conflict; retry those.
      for (let attempt = 0; ; attempt++) {
        try {
          await admin.query(`create database "${ctx.name}" template "${TEMPLATE_DB}"`);
          break;
        } catch (error) {
          if ((error as { code?: string }).code !== "55006" || attempt >= 20) throw error;
          await new Promise((r) => setTimeout(r, 100));
        }
      }
    } finally {
      await admin.end();
    }
    const { db, pool } = createDb(databaseUrl(ctx.name));
    ctx.db = db;
    ctx.pool = pool;
  });

  afterAll(async () => {
    await ctx.pool?.end();
    const admin = new Client({ connectionString: adminUrl() });
    await admin.connect();
    await admin.query(`drop database if exists "${ctx.name}" with (force)`);
    await admin.end();
  });

  return ctx;
}

export function expectOk<T extends object>(result: Result<T>): { ok: true } & T {
  if (!result.ok) expect.fail(`Expected ok, got error "${result.error}"`);
  return result;
}

export async function newViewer(db: Db): Promise<Viewer & { browserId: string }> {
  const { browserId } = await createBrowser(db);
  return { browserId, isSuperAdmin: false };
}

export async function newSuperAdmin(db: Db): Promise<Viewer> {
  const { browserId, token } = await createBrowser(db);
  expect(await signInSuperAdmin(db, browserId, SUPER_CODE, SUPER_CODE)).toBe(true);
  const viewer = await resolveViewer(db, token, SUPER_CODE);
  expect(viewer.isSuperAdmin).toBe(true);
  return viewer;
}

export type TestPlayer = { viewer: Viewer; playerId: string; name: string };
export type TestGame = { gameId: string; inviteCode: string; admin: Viewer; players: TestPlayer[] };

export async function createSetupGame(
  db: Db,
  options: { players: number; contracts?: number; name?: string },
): Promise<TestGame> {
  const admin = await newViewer(db);
  const { gameId } = expectOk(await createGame(db, admin, { name: options.name ?? "Test game" }));
  const inviteCode = await getInviteCode(db, gameId);

  const contractCount = options.contracts ?? options.players;
  if (contractCount > 0) {
    const text = Array.from({ length: contractCount }, (_, i) => `Secret contract #${i + 1}`).join("\n");
    expectOk(await addContracts(db, admin, { gameId, text }));
  }

  const joined: TestPlayer[] = [];
  for (let i = 0; i < options.players; i++) {
    const viewer = await newViewer(db);
    const name = `Player ${i + 1}`;
    const { playerId } = expectOk(await joinGame(db, viewer, { inviteCode, displayName: name }));
    joined.push({ viewer, playerId, name });
  }
  return { gameId, inviteCode, admin, players: joined };
}

export async function createStartedGame(db: Db, playerCount: number): Promise<TestGame> {
  const game = await createSetupGame(db, { players: playerCount });
  expectOk(await startGame(db, game.admin, { gameId: game.gameId }));
  return game;
}

async function getInviteCode(db: Db, gameId: string): Promise<string> {
  const [row] = await db.select({ inviteCode: games.inviteCode }).from(games).where(eq(games.id, gameId));
  return row.inviteCode;
}

/** Reads the raw chain straight from the database, bypassing the privacy-filtered queries. */
export async function readChain(db: Db, gameId: string) {
  return db
    .select({
      id: players.id,
      status: players.status,
      targetId: players.targetPlayerId,
      contractId: players.contractId,
    })
    .from(players)
    .where(eq(players.gameId, gameId));
}

/** The assignment as the player would see it, for building a confirmation. */
export async function confirmationFor(db: Db, viewer: Viewer, gameId: string) {
  const mine = await getMyGame(db, viewer, gameId);
  if (!mine?.assignment) expect.fail("Player has no assignment");
  return {
    gameId,
    expectedTargetId: mine.assignment.targetId,
    expectedContractId: mine.assignment.contractId,
  };
}
