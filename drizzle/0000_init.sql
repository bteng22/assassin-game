CREATE TYPE "public"."game_status" AS ENUM('setup', 'active', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."player_status" AS ENUM('active', 'eliminated');--> statement-breakpoint
CREATE TABLE "browsers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"super_admin_code_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "browsers_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contracts_game_id_id" UNIQUE("game_id","id")
);
--> statement-breakpoint
CREATE TABLE "eliminations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"assassin_player_id" uuid NOT NULL,
	"eliminated_player_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"eliminated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eliminations_once_per_player" UNIQUE("eliminated_player_id"),
	CONSTRAINT "eliminations_sequence" UNIQUE("game_id","sequence"),
	CONSTRAINT "eliminations_not_self" CHECK ("eliminations"."assassin_player_id" <> "eliminations"."eliminated_player_id")
);
--> statement-breakpoint
CREATE TABLE "game_admins" (
	"game_id" uuid NOT NULL,
	"browser_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_admins_game_id_browser_id_pk" PRIMARY KEY("game_id","browser_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" "game_status" DEFAULT 'setup' NOT NULL,
	"invite_code" text NOT NULL,
	"admin_claim_token_hash" text,
	"winner_player_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "games_invite_code_unique" UNIQUE("invite_code"),
	CONSTRAINT "games_winner_only_when_completed" CHECK ("games"."winner_player_id" is null or "games"."status" = 'completed')
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"browser_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"display_name_key" text NOT NULL,
	"status" "player_status" DEFAULT 'active' NOT NULL,
	"target_player_id" uuid,
	"contract_id" uuid,
	"elimination_count" integer DEFAULT 0 NOT NULL,
	"finish_rank" integer,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"eliminated_at" timestamp with time zone,
	CONSTRAINT "players_game_id_id" UNIQUE("game_id","id"),
	CONSTRAINT "players_one_seat_per_browser" UNIQUE("game_id","browser_id"),
	CONSTRAINT "players_unique_name" UNIQUE("game_id","display_name_key"),
	CONSTRAINT "players_no_self_target" CHECK ("players"."target_player_id" <> "players"."id"),
	CONSTRAINT "players_eliminated_have_no_assignment" CHECK ("players"."status" = 'active' or ("players"."target_player_id" is null and "players"."contract_id" is null)),
	CONSTRAINT "players_assignment_complete" CHECK (("players"."target_player_id" is null) = ("players"."contract_id" is null))
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminations" ADD CONSTRAINT "eliminations_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminations" ADD CONSTRAINT "eliminations_assassin_same_game" FOREIGN KEY ("game_id","assassin_player_id") REFERENCES "public"."players"("game_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminations" ADD CONSTRAINT "eliminations_victim_same_game" FOREIGN KEY ("game_id","eliminated_player_id") REFERENCES "public"."players"("game_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eliminations" ADD CONSTRAINT "eliminations_contract_same_game" FOREIGN KEY ("game_id","contract_id") REFERENCES "public"."contracts"("game_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_admins" ADD CONSTRAINT "game_admins_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_admins" ADD CONSTRAINT "game_admins_browser_id_browsers_id_fk" FOREIGN KEY ("browser_id") REFERENCES "public"."browsers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_winner_player_id_players_id_fk" FOREIGN KEY ("winner_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_browser_id_browsers_id_fk" FOREIGN KEY ("browser_id") REFERENCES "public"."browsers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_target_same_game" FOREIGN KEY ("game_id","target_player_id") REFERENCES "public"."players"("game_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_contract_same_game" FOREIGN KEY ("game_id","contract_id") REFERENCES "public"."contracts"("game_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "players_target_held_once" ON "players" USING btree ("target_player_id") WHERE "players"."target_player_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "players_contract_held_once" ON "players" USING btree ("contract_id") WHERE "players"."contract_id" is not null;--> statement-breakpoint
CREATE INDEX "players_browser_id" ON "players" USING btree ("browser_id");