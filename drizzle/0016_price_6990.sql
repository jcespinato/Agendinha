-- Mensalidade passou de R$ 59,90 para R$ 69,90: atualiza assinaturas e faturas em aberto do preço antigo.
UPDATE "subscriptions" SET "price_cents" = 6990 WHERE "price_cents" = 5990;--> statement-breakpoint
UPDATE "invoices" SET "amount_cents" = 6990 WHERE "amount_cents" = 5990 AND "status" = 'open';
