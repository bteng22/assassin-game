// Pure game logic: no database, no I/O. Randomness is injected so tests can be deterministic.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 100;

/** Returns a uniformly random integer in [0, maxExclusive). Production passes crypto.randomInt. */
export type Rng = (maxExclusive: number) => number;

export type PlayerStatus = "active" | "eliminated";

export type ChainPlayer = {
  id: string;
  status: PlayerStatus;
  targetId: string | null;
  contractId: string | null;
};

export type Assignment = { targetId: string; contractId: string };

export type CreateAssignmentsError =
  | "too_few_players"
  | "too_many_players"
  | "not_enough_contracts"
  | "duplicate_ids";

export type CreateAssignmentsResult =
  | { ok: true; assignments: Map<string, Assignment> }
  | { ok: false; error: CreateAssignmentsError };

export type Elimination = {
  assassinId: string;
  victimId: string;
  /** The contract the assassin just completed. */
  completedContractId: string;
  /** Null when this was the final elimination. */
  newTargetId: string | null;
  newContractId: string | null;
  /** Number of active players before this elimination. The winner is rank 1. */
  victimFinishRank: number;
  isFinal: boolean;
};

export type EliminateError =
  /** The assassin is not a player in this game, or has been eliminated. */
  | "not_active"
  /** The assassin has no assignment, e.g. they already won. */
  | "no_assignment"
  /** The assignment the player confirmed is no longer their current one. */
  | "stale";

export type EliminateResult =
  | { ok: true; elimination: Elimination }
  | { ok: false; error: EliminateError };

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) {
      throw new Error(`rng returned ${j}, expected an integer in [0, ${i}]`);
    }
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Builds one random cycle containing every player and gives each player a distinct contract.
 * Target order and contract choice are shuffled independently.
 */
export function createAssignments(
  playerIds: readonly string[],
  contractIds: readonly string[],
  rng: Rng,
): CreateAssignmentsResult {
  if (playerIds.length < MIN_PLAYERS) return { ok: false, error: "too_few_players" };
  if (playerIds.length > MAX_PLAYERS) return { ok: false, error: "too_many_players" };
  if (contractIds.length < playerIds.length) return { ok: false, error: "not_enough_contracts" };
  if (new Set(playerIds).size !== playerIds.length || new Set(contractIds).size !== contractIds.length) {
    return { ok: false, error: "duplicate_ids" };
  }

  const players = shuffle(playerIds, rng);
  const contracts = shuffle(contractIds, rng);
  const assignments = new Map<string, Assignment>();
  players.forEach((playerId, i) => {
    assignments.set(playerId, {
      targetId: players[(i + 1) % players.length],
      contractId: contracts[i],
    });
  });
  return { ok: true, assignments };
}

/**
 * Validates an assassination against the assignment the player confirmed and computes its effects.
 * Throws if the chain itself is corrupt, since that indicates a bug rather than a user error.
 */
export function eliminate(
  players: readonly ChainPlayer[],
  assassinId: string,
  expected: Assignment,
): EliminateResult {
  const assassin = players.find((p) => p.id === assassinId);
  if (!assassin || assassin.status !== "active") return { ok: false, error: "not_active" };
  if (assassin.targetId === null || assassin.contractId === null) {
    return { ok: false, error: "no_assignment" };
  }
  if (assassin.targetId !== expected.targetId || assassin.contractId !== expected.contractId) {
    return { ok: false, error: "stale" };
  }

  const victim = players.find((p) => p.id === assassin.targetId);
  if (!victim || victim.status !== "active" || victim.targetId === null || victim.contractId === null) {
    throw new Error(`Corrupt chain: ${assassinId} targets an invalid player ${assassin.targetId}`);
  }

  const isFinal = victim.targetId === assassinId;
  return {
    ok: true,
    elimination: {
      assassinId,
      victimId: victim.id,
      completedContractId: assassin.contractId,
      newTargetId: isFinal ? null : victim.targetId,
      newContractId: isFinal ? null : victim.contractId,
      victimFinishRank: players.filter((p) => p.status === "active").length,
      isFinal,
    },
  };
}

export type AdminElimination = {
  victimId: string;
  /** The player who was hunting the victim. They take over the victim's target. */
  inheritorId: string;
  /** Null when this was the final elimination and the inheritor wins. */
  newTargetId: string | null;
  /** Number of active players before this elimination. The winner is rank 1. */
  victimFinishRank: number;
  isFinal: boolean;
};

export type AdminEliminateResult =
  | { ok: true; elimination: AdminElimination }
  | { ok: false; error: "not_found" | "assignment_changed" };

/**
 * The Boss takes a player out. The player hunting them inherits their target, but not their
 * contract: the caller must supply a fresh one, because the victim (or whoever exposed them) may
 * know the old one. `expected` is what the admin saw, so a hit that landed since is not overridden.
 */
export function adminEliminate(
  players: readonly ChainPlayer[],
  victimId: string,
  expected: { inheritorId: string; victimTargetId: string },
): AdminEliminateResult {
  const victim = players.find((p) => p.id === victimId);
  if (!victim) return { ok: false, error: "not_found" };
  if (victim.status !== "active" || victim.targetId !== expected.victimTargetId) {
    return { ok: false, error: "assignment_changed" };
  }
  const inheritor = players.find((p) => p.status === "active" && p.targetId === victimId);
  if (!inheritor || victim.targetId === null) {
    throw new Error(`Corrupt chain: no valid hunter for active player ${victimId}`);
  }
  if (inheritor.id !== expected.inheritorId) return { ok: false, error: "assignment_changed" };

  const isFinal = victim.targetId === inheritor.id;
  return {
    ok: true,
    elimination: {
      victimId,
      inheritorId: inheritor.id,
      newTargetId: isFinal ? null : victim.targetId,
      victimFinishRank: players.filter((p) => p.status === "active").length,
      isFinal,
    },
  };
}

/** Returns a new player list with the elimination applied. */
export function applyElimination(
  players: readonly ChainPlayer[],
  elimination: Elimination,
): ChainPlayer[] {
  return players.map((p) => {
    if (p.id === elimination.victimId) {
      return { ...p, status: "eliminated", targetId: null, contractId: null };
    }
    if (p.id === elimination.assassinId) {
      return { ...p, targetId: elimination.newTargetId, contractId: elimination.newContractId };
    }
    return p;
  });
}

/** Lists every way an active game's chain breaks the rules. An empty list means the chain is valid. */
export function findInvariantViolations(players: readonly ChainPlayer[]): string[] {
  const violations: string[] = [];
  const byId = new Map(players.map((p) => [p.id, p]));
  if (byId.size !== players.length) violations.push("duplicate player ids");

  for (const p of players) {
    if (p.status === "eliminated" && (p.targetId !== null || p.contractId !== null)) {
      violations.push(`eliminated player ${p.id} still has an assignment`);
    }
  }

  const active = players.filter((p) => p.status === "active");
  if (active.length === 0) {
    violations.push("no active players");
    return violations;
  }
  if (active.length === 1) {
    const [winner] = active;
    if (winner.targetId !== null || winner.contractId !== null) {
      violations.push(`last player ${winner.id} still has an assignment`);
    }
    return violations;
  }

  const contracts = new Set<string>();
  for (const p of active) {
    if (p.targetId === null || p.contractId === null) {
      violations.push(`active player ${p.id} has no assignment`);
      continue;
    }
    if (p.targetId === p.id) violations.push(`player ${p.id} targets themselves`);
    const target = byId.get(p.targetId);
    if (!target) violations.push(`player ${p.id} targets unknown player ${p.targetId}`);
    else if (target.status !== "active") {
      violations.push(`player ${p.id} targets eliminated player ${p.targetId}`);
    }
    if (contracts.has(p.contractId)) violations.push(`contract ${p.contractId} is held twice`);
    contracts.add(p.contractId);
  }
  if (violations.length > 0) return violations;

  // Following targets from any active player must visit every active player once and return.
  const visited = new Set<string>();
  let current = active[0];
  while (!visited.has(current.id)) {
    visited.add(current.id);
    current = byId.get(current.targetId!)!;
  }
  if (current.id !== active[0].id || visited.size !== active.length) {
    violations.push("active players do not form one continuous cycle");
  }
  return violations;
}

export function assertInvariants(players: readonly ChainPlayer[]): void {
  const violations = findInvariantViolations(players);
  if (violations.length > 0) {
    throw new Error(`Game invariants violated: ${violations.join("; ")}`);
  }
}
