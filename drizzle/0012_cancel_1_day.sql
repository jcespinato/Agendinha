ALTER TABLE "tenants" ALTER COLUMN "cancel_advance_minutes" SET DEFAULT 1440;--> statement-breakpoint
-- Cliente desmarca/remarca sozinho até 1 dia antes (pedido do dono da plataforma); depois disso só o negócio.
UPDATE "tenants" SET "cancel_advance_minutes" = 1440 WHERE "cancel_advance_minutes" = 120;
