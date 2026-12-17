-- Migração escrita à mão: isolamento por tenant (RLS) e restrição de conflito de horário.
-- Ver docs/DECISOES.md (D-04, D-05, D-06).

-- 1. Extensões -----------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

-- 2. Papel da aplicação: criado por scripts/migrate.ts (nome e senha vêm de DATABASE_URL),
--    sem BYPASSRLS e sem ser dono das tabelas.

-- 3. Contexto da requisição ----------------------------------------------------
-- A aplicação define app.tenant_id / app.user_id com set_config(..., true), ou seja,
-- só para a transação corrente. Sem contexto, as funções devolvem NULL e as políticas
-- não liberam nenhuma linha (nenhuma consulta sem tenant).
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_current_user() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;--> statement-breakpoint

-- Liga RLS (FORCE, inclusive para o dono da tabela) com a política padrão por tenant.
CREATE OR REPLACE FUNCTION app_enable_tenant_rls(tbl regclass) RETURNS void
  LANGUAGE plpgsql
  AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %s', tbl);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %s USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())',
    tbl
  );
END
$$;--> statement-breakpoint

-- 4. RLS nas tabelas de dados do negócio -----------------------------------------
SELECT app_enable_tenant_rls('professionals');--> statement-breakpoint
SELECT app_enable_tenant_rls('working_hours');--> statement-breakpoint
SELECT app_enable_tenant_rls('time_off');--> statement-breakpoint
SELECT app_enable_tenant_rls('service_categories');--> statement-breakpoint
SELECT app_enable_tenant_rls('services');--> statement-breakpoint
SELECT app_enable_tenant_rls('professional_services');--> statement-breakpoint
SELECT app_enable_tenant_rls('customers');--> statement-breakpoint
SELECT app_enable_tenant_rls('appointments');--> statement-breakpoint
SELECT app_enable_tenant_rls('appointment_items');--> statement-breakpoint
SELECT app_enable_tenant_rls('audit_log');--> statement-breakpoint

-- Vínculos: o usuário logado enxerga os próprios vínculos (para escolher o negócio);
-- dentro de um negócio, enxerga os vínculos daquele negócio. Só grava no negócio corrente.
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON memberships
  USING (tenant_id = app_current_tenant() OR user_id = app_current_user())
  WITH CHECK (tenant_id = app_current_tenant());--> statement-breakpoint

-- 5. Sem conflito de horário: restrição de exclusão por profissional + intervalo ----
-- Agendamentos cancelados ou excluídos não ocupam a agenda.
ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, block_ends_at, '[)') WITH &&
  ) WHERE (status <> 'cancelled' AND deleted_at IS NULL);--> statement-breakpoint

ALTER TABLE appointments
  ADD CONSTRAINT appointments_valid_range CHECK (ends_at > starts_at AND block_ends_at >= ends_at);--> statement-breakpoint
ALTER TABLE time_off
  ADD CONSTRAINT time_off_valid_range CHECK (ends_at > starts_at);--> statement-breakpoint
ALTER TABLE working_hours
  ADD CONSTRAINT working_hours_valid CHECK (
    weekday BETWEEN 0 AND 6 AND start_minute >= 0 AND end_minute <= 1440 AND end_minute > start_minute
  );--> statement-breakpoint
ALTER TABLE tenants
  ADD CONSTRAINT tenants_slug_format CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$');--> statement-breakpoint
ALTER TABLE customers
  ADD CONSTRAINT customers_phone_e164 CHECK (phone ~ '^\+[1-9][0-9]{7,14}$');
