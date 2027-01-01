ALTER TABLE "eliminations" ALTER COLUMN "assassin_player_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "eliminations" ALTER COLUMN "contract_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "eliminations" ADD CONSTRAINT "eliminations_assassin_and_contract_together" CHECK (("eliminations"."assassin_player_id" is null) = ("eliminations"."contract_id" is null));