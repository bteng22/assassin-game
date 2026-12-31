import type { ServiceError } from "@/server/services/common";

const MESSAGES: Record<ServiceError, string> = {
  not_found: "That game doesn't exist or is no longer available.",
  forbidden: "You don't have permission to do that.",
  no_session: "Your browser session expired. Refresh the page and try again.",
  game_not_in_setup: "The game has already started.",
  game_not_active: "The game isn't in progress.",
  game_already_ended: "The game has already ended.",
  invalid_name: "Enter a name between 1 and 30 characters.",
  name_taken: "Someone in this game already has that name.",
  game_full: "This game is full (100 players).",
  invalid_contract: "Each contract must be between 1 and 280 characters.",
  too_many_contracts: "A game can have at most 500 contracts.",
  too_few_players: "You need at least 3 players to start.",
  not_enough_contracts: "You need at least as many contracts as players to start.",
  not_a_player: "You're not a player in this game.",
  not_active: "You've been wasted.",
  no_assignment: "You don't have a target.",
  stale: "Your assignment has changed. Refresh the page and try again.",
  assignment_changed: "This player's assignment changed. Refresh the page and try again.",
  admin_cannot_play: "The Boss runs the game and can't play in it.",
  invalid_token: "This link is invalid or has already been used.",
};

export function errorMessage(error: ServiceError): string {
  return MESSAGES[error];
}

/** State returned by form actions used with useActionState. */
export type FormState = {
  error: string | null;
  /** Submitted values, so a failed form can be refilled instead of cleared. */
  values?: Record<string, string>;
};

export const INITIAL_FORM_STATE: FormState = { error: null };
