-- RLS das tabelas da Fase 3 (financeiro e produtos).
SELECT app_enable_tenant_rls('products');--> statement-breakpoint
SELECT app_enable_tenant_rls('appointment_products');--> statement-breakpoint
SELECT app_enable_tenant_rls('payments');--> statement-breakpoint
SELECT app_enable_tenant_rls('expenses');
