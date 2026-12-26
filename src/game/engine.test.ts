import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyElimination,
  assertInvariants,
  createAssignments,
  eliminate,
  findInvariantViolations,
  MAX_PLAYERS,
  type ChainPlayer,
  type Elimination,
  type Rng,
} from "./engine";

/** Deterministic RNG (mulberry32) so failures are reproducible. */
function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return (maxExclusive) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(r * maxExclusive);
  };
}

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

/** Builds an active chain where names[i] targets names[i + 1] with contracts[i]. */
function chain(names: string[], contracts: string[]): ChainPlayer[] {
  return names.map((id, i) => ({
    id,
    status: "active",
    targetId: names[(i + 1) % names.length],
    contractId: contracts[i],
  }));
}

function startGame(playerIds: string[], contractIds: string[], rng: Rng): ChainPlayer[] {
  const result = createAssignments(playerIds, contractIds, rng);
  if (!result.ok) throw new Error(result.error);
  return playerIds.map((id) => ({ id, status: "active", ...result.assignments.get(id)! }));
}

function mustEliminate(players: ChainPlayer[], assassinId: string): {
  players: ChainPlayer[];
  elimination: Elimination;
} {
  const assassin = players.find((p) => p.id === assassinId)!;
  const result = eliminate(players, assassinId, {
    targetId: assassin.targetId!,
    contractId: assassin.contractId!,
  });
  if (!result.ok) throw new Error(result.error);
  return { players: applyElimination(players, result.elimination), elimination: result.elimination };
}

const find = (players: ChainPlayer[], id: string) => players.find((p) => p.id === id)!;

describe("createAssignments", () => {
  it.each([
    ["too_few_players", ids("p", 2), ids("c", 5)],
    ["too_many_players", ids("p", MAX_PLAYERS + 1), ids("c", MAX_PLAYERS + 1)],
    ["not_enough_contracts", ids("p", 5), ids("c", 4)],
    ["duplicate_ids", ["a", "b", "a"], ids("c", 3)],
    ["duplicate_ids", ids("p", 3), ["c", "c", "d"]],
  ])("rejects %s", (error, players, contracts) => {
    expect(createAssignments(players, contracts, seededRng(1))).toEqual({ ok: false, error });
  });

  it("accepts the minimum and maximum player counts", () => {
    expect(createAssignments(ids("p", 3), ids("c", 3), seededRng(1)).ok).toBe(true);
    expect(createAssignments(ids("p", MAX_PLAYERS), ids("c", MAX_PLAYERS), seededRng(1)).ok).toBe(true);
  });

  it("forms one cycle with distinct contracts and leaves extra contracts unused", () => {
    const contracts = ids("c", 9);
    const players = startGame(ids("p", 6), contracts, seededRng(42));
    expect(findInvariantViolations(players)).toEqual([]);
    const assigned = players.map((p) => p.contractId!);
    expect(new Set(assigned).size).toBe(6);
    expect(assigned.every((c) => contracts.includes(c))).toBe(true);
  });

  it("gives each player an equal chance of targeting each other player", () => {
    const rng = seededRng(7);
    const counts = new Map<string, number>();
    const runs = 6000;
    for (let i = 0; i < runs; i++) {
      const result = createAssignments(["a", "b", "c", "d"], ids("c", 4), rng);
      if (!result.ok) throw new Error(result.error);
      const target = result.assignments.get("a")!.targetId;
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(["b", "c", "d"]);
    for (const count of counts.values()) {
      expect(count / runs).toBeGreaterThan(0.3);
      expect(count / runs).toBeLessThan(0.37);
    }
  });
});

describe("eliminate", () => {
  const names = ["alice", "bob", "charlie", "david"];
  const contracts = ["A", "B", "C", "D"];

  it("plays the PRD example to completion", () => {
    let players = chain(names, contracts);

    let step = mustEliminate(players, "alice");
    expect(step.elimination).toEqual({
      assassinId: "alice",
      victimId: "bob",
      completedContractId: "A",
      newTargetId: "charlie",
      newContractId: "B",
      victimFinishRank: 4,
      isFinal: false,
    });
    players = step.players;
    assertInvariants(players);

    step = mustEliminate(players, "charlie");
    expect(step.elimination).toMatchObject({
      victimId: "david",
      completedContractId: "C",
      newTargetId: "alice",
      newContractId: "D",
      victimFinishRank: 3,
      isFinal: false,
    });
    players = step.players;
    assertInvariants(players);

    step = mustEliminate(players, "alice");
    expect(step.elimination).toEqual({
      assassinId: "alice",
      victimId: "charlie",
      completedContractId: "B",
      newTargetId: null,
      newContractId: null,
      victimFinishRank: 2,
      isFinal: true,
    });
    players = step.players;
    assertInvariants(players);
    expect(find(players, "alice")).toEqual({
      id: "alice",
      status: "active",
      targetId: null,
      contractId: null,
    });
  });

  it("rejects a confirmation for an outdated target or contract", () => {
    const players = chain(names, contracts);
    expect(eliminate(players, "alice", { targetId: "charlie", contractId: "A" })).toEqual({
      ok: false,
      error: "stale",
    });
    expect(eliminate(players, "alice", { targetId: "bob", contractId: "B" })).toEqual({
      ok: false,
      error: "stale",
    });
  });

  it("rejects eliminated, unknown and winning players", () => {
    const afterBob = mustEliminate(chain(names, contracts), "alice").players;
    expect(eliminate(afterBob, "bob", { targetId: "charlie", contractId: "B" })).toEqual({
      ok: false,
      error: "not_active",
    });
    expect(eliminate(afterBob, "zoe", { targetId: "alice", contractId: "A" })).toEqual({
      ok: false,
      error: "not_active",
    });

    let players = chain(["alice", "bob", "charlie"], ["A", "B", "C"]);
    players = mustEliminate(players, "alice").players;
    players = mustEliminate(players, "alice").players;
    expect(eliminate(players, "alice", { targetId: "alice", contractId: "C" })).toEqual({
      ok: false,
      error: "no_assignment",
    });
  });

  it("fails Bob's pending submission if Alice eliminates him first", () => {
    let players = chain(names, contracts);
    players = mustEliminate(players, "alice").players;
    expect(eliminate(players, "bob", { targetId: "charlie", contractId: "B" })).toEqual({
      ok: false,
      error: "not_active",
    });
  });

  it("lets Alice inherit Bob's updated assignment if Bob eliminates Charlie first", () => {
    let players = chain(names, contracts);
    players = mustEliminate(players, "bob").players;
    const result = eliminate(players, "alice", { targetId: "bob", contractId: "A" });
    expect(result).toMatchObject({
      ok: true,
      elimination: { victimId: "bob", newTargetId: "david", newContractId: "C" },
    });
  });

  it("throws on a corrupt chain instead of guessing", () => {
    const players = chain(names, contracts);
    players[1] = { ...players[1], status: "eliminated", targetId: null, contractId: null };
    expect(() => eliminate(players, "alice", { targetId: "bob", contractId: "A" })).toThrow(
      /Corrupt chain/,
    );
  });
});

describe("findInvariantViolations", () => {
  it("accepts a valid chain and a finished game", () => {
    expect(findInvariantViolations(chain(["a", "b", "c"], ["1", "2", "3"]))).toEqual([]);
    expect(
      findInvariantViolations([
        { id: "a", status: "active", targetId: null, contractId: null },
        { id: "b", status: "eliminated", targetId: null, contractId: null },
      ]),
    ).toEqual([]);
  });

  it("detects two separate cycles", () => {
    const players = [...chain(["a", "b"], ["1", "2"]), ...chain(["c", "d"], ["3", "4"])];
    expect(findInvariantViolations(players)).toContain(
      "active players do not form one continuous cycle",
    );
  });

  it("detects broken assignments", () => {
    const players = chain(["a", "b", "c"], ["1", "1", "3"]);
    players[2] = { ...players[2], targetId: "c" };
    const violations = findInvariantViolations(players);
    expect(violations).toContain("contract 1 is held twice");
    expect(violations).toContain("player c targets themselves");
  });

  it("detects eliminated players that are still targeted or hold assignments", () => {
    const players = chain(["a", "b", "c"], ["1", "2", "3"]);
    players[1] = { ...players[1], status: "eliminated" };
    const violations = findInvariantViolations(players);
    expect(violations).toContain("eliminated player b still has an assignment");
    expect(violations).toContain("player a targets eliminated player b");
  });
});

describe("full games (property-based)", () => {
  it("keeps the chain valid until exactly one winner remains", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 3, max: MAX_PLAYERS }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer(),
        (n, extraContracts, seed) => {
          const rng = seededRng(seed);
          let players = startGame(ids("p", n), ids("c", n + extraContracts), rng);
          assertInvariants(players);

          const ranks: number[] = [];
          const completedContracts = new Set<string>();
          const eliminationCounts = new Map<string, number>();
          let finished = false;

          for (let i = 0; i < n - 1; i++) {
            expect(finished).toBe(false);
            const active = players.filter((p) => p.status === "active");
            const assassinId = active[rng(active.length)].id;
            const step = mustEliminate(players, assassinId);
            players = step.players;
            assertInvariants(players);

            ranks.push(step.elimination.victimFinishRank);
            completedContracts.add(step.elimination.completedContractId);
            eliminationCounts.set(assassinId, (eliminationCounts.get(assassinId) ?? 0) + 1);
            finished = step.elimination.isFinal;
          }

          expect(finished).toBe(true);
          const remaining = players.filter((p) => p.status === "active");
          expect(remaining).toHaveLength(1);
          expect(remaining[0]).toMatchObject({ targetId: null, contractId: null });
          expect([1, ...ranks].sort((a, b) => a - b)).toEqual(
            Array.from({ length: n }, (_, i) => i + 1),
          );
          expect(completedContracts.size).toBe(n - 1);
          expect([...eliminationCounts.values()].reduce((a, b) => a + b, 0)).toBe(n - 1);
        },
      ),
      { numRuns: 300 },
    );
  });
});
