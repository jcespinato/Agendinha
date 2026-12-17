import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { platformDb } from "@/db/client";

/**
 * Garante por construção (RNF-05) que toda tabela com tenant_id tem RLS ligado e forçado,
 * com política. Uma tabela nova esquecida faz este teste falhar.
 */
const ROUTING_TABLES = new Set([
  // Lida antes de saber o negócio (resolve slug antigo → atual); só contém slugs públicos.
  "tenant_slug_history",
  // Tokens OAuth do conector MCP: lidos pelo hash antes de saber o negócio, como sessions (D-32).
  "oauth_grants",
  "subscriptions",
  "invoices",
]);

describe("cobertura de RLS", () => {
  it("toda tabela com tenant_id tem RLS ENABLE + FORCE e política", async () => {
    const res = await platformDb().execute<{ table_name: string; rls: boolean; force: boolean; policies: number }>(sql`
      select c.table_name,
             cl.relrowsecurity as rls,
             cl.relforcerowsecurity as force,
             (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.table_name) as policies
        from information_schema.columns c
        join pg_class cl on cl.relname = c.table_name and cl.relnamespace = 'public'::regnamespace
       where c.table_schema = 'public' and c.column_name = 'tenant_id'
       order by c.table_name`);
    const rows = res.rows.filter((r) => !ROUTING_TABLES.has(r.table_name));
    expect(rows.length).toBeGreaterThanOrEqual(11);
    const missing = rows.filter((r) => !r.rls || !r.force || r.policies < 1).map((r) => r.table_name);
    expect(missing).toEqual([]);
  });

  it("o papel da aplicação não é superusuário nem tem BYPASSRLS", async () => {
    const res = await platformDb().execute<{ rolsuper: boolean; rolbypassrls: boolean }>(
      sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(res.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("o papel da aplicação não é dono de nenhuma tabela", async () => {
    const res = await platformDb().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_tables where schemaname = 'public' and tableowner = current_user`,
    );
    expect(res.rows[0].n).toBe(0);
  });
});
