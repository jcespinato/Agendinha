import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { appointments, customers, memberships, services } from "@/db/schema";
import { listAppointments } from "@/server/repo/appointments";
import { listProfessionals, listServices } from "@/server/repo/catalog";
import { getCustomer, listCustomers, updateCustomer } from "@/server/repo/customers";
import { listUserMemberships } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/**
 * Critério da Fase 0 (SDD §11): dois negócios de teste sem vazamento de dados.
 * O negócio A nunca lê, altera, apaga ou grava dados do negócio B — garantido pelo banco (RLS).
 */
let A: TenantFixture;
let B: TenantFixture;
let tables: string[];

const ident = (t: string) => sql.raw(`"${t.replace(/"/g, "")}"`);

async function countFor(tenantId: string, table: string, ofTenant: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${ident(table)} where tenant_id = ${ofTenant}`);
    return r.rows[0].n;
  });
}

beforeAll(async () => {
  A = await createTenantFixture("a");
  B = await createTenantFixture("b");
  const res = await platformDb().execute<{ relname: string }>(
    sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity order by relname`,
  );
  tables = res.rows.map((r) => r.relname);
});

describe("isolamento por RLS em todas as tabelas do negócio", () => {
  it("há dados dos dois negócios em todas as tabelas", async () => {
    for (const table of tables) {
      expect(await countFor(A.tenantId, table, A.tenantId), `${table} A`).toBeGreaterThan(0);
      expect(await countFor(B.tenantId, table, B.tenantId), `${table} B`).toBeGreaterThan(0);
    }
  });

  it("A não lê nenhuma linha de B (SELECT)", async () => {
    for (const table of tables) {
      expect(await countFor(A.tenantId, table, B.tenantId), table).toBe(0);
      // Sem filtro: tudo que A vê é de A.
      const other = await withTenant(A.tenantId, async (tx) => {
        const r = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from ${ident(table)} where tenant_id <> ${A.tenantId}`,
        );
        return r.rows[0].n;
      });
      expect(other, table).toBe(0);
    }
  });

  it("A não altera nem apaga linhas de B (UPDATE/DELETE afetam 0 linhas)", async () => {
    for (const table of tables) {
      const before = await countFor(B.tenantId, table, B.tenantId);
      await withTenant(A.tenantId, async (tx) => {
        const up = await tx.execute(sql`update ${ident(table)} set tenant_id = tenant_id where tenant_id = ${B.tenantId}`);
        expect(up.rowCount, `update ${table}`).toBe(0);
        const del = await tx.execute(sql`delete from ${ident(table)} where tenant_id = ${B.tenantId}`);
        expect(del.rowCount, `delete ${table}`).toBe(0);
      });
      expect(await countFor(B.tenantId, table, B.tenantId), table).toBe(before);
    }
  });

  it("A não grava linhas com o tenant_id de B (INSERT barrado pela política)", async () => {
    await expect(
      withTenant(A.tenantId, (tx) =>
        tx.insert(customers).values({ tenantId: B.tenantId, name: "Intruso", phone: "+5511900000001" }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(A.tenantId, (tx) =>
        tx.insert(services).values({ tenantId: B.tenantId, name: "Intruso", durationMinutes: 30, priceCents: 1 }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(A.tenantId, (tx) => tx.insert(memberships).values({ tenantId: B.tenantId, userId: A.userId, role: "owner" })),
    ).rejects.toThrow();
  });

  it("A não move uma linha própria para B (WITH CHECK no UPDATE)", async () => {
    await expect(
      withTenant(A.tenantId, (tx) => tx.update(customers).set({ tenantId: B.tenantId }).where(eq(customers.id, A.customerId))),
    ).rejects.toThrow();
  });

  it("A não aponta para registros de B nem sabendo o UUID (FK composta)", async () => {
    const start = new Date("2031-01-01T12:00:00Z");
    await expect(
      withTenant(A.tenantId, (tx) =>
        tx.insert(appointments).values({
          tenantId: A.tenantId,
          customerId: A.customerId,
          professionalId: B.professionalId, // profissional de B
          startsAt: start,
          endsAt: new Date(start.getTime() + 1800_000),
          blockEndsAt: new Date(start.getTime() + 1800_000),
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(A.tenantId, (tx) =>
        tx.insert(appointments).values({
          tenantId: A.tenantId,
          customerId: B.customerId, // cliente de B
          professionalId: A.professionalId,
          startsAt: start,
          endsAt: new Date(start.getTime() + 1800_000),
          blockEndsAt: new Date(start.getTime() + 1800_000),
        }),
      ),
    ).rejects.toThrow();
  });

  it("sem contexto de negócio, nenhuma consulta devolve dados e nenhuma gravação passa", async () => {
    const db = platformDb();
    for (const table of tables) {
      const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from ${ident(table)}`);
      expect(r.rows[0].n, table).toBe(0);
    }
    await expect(db.insert(customers).values({ tenantId: A.tenantId, name: "Sem contexto", phone: "+5511900000002" })).rejects.toThrow();
  });

  it("o contexto vale só para a transação (não vaza para a próxima conexão do pool)", async () => {
    await withTenant(A.tenantId, async () => {});
    const r = await platformDb().execute<{ v: string | null }>(sql`select current_setting('app.tenant_id', true) as v`);
    expect(r.rows[0].v ?? "").toBe("");
  });
});

describe("isolamento nas funções de dados usadas pelas rotas", () => {
  it("listagens de A só trazem dados de A", async () => {
    const range = { from: new Date(Date.now() - 864e5), to: new Date(Date.now() + 10 * 864e5) };
    const [ap, cu, sv, pr] = await Promise.all([
      listAppointments(A.tenantId, range),
      listCustomers(A.tenantId),
      listServices(A.tenantId),
      listProfessionals(A.tenantId),
    ]);
    expect(ap.map((x) => x.id)).toEqual([A.appointmentId]);
    expect(cu.map((x) => x.id)).toEqual([A.customerId]);
    expect(sv.map((x) => x.id)).toEqual([A.serviceId]);
    expect(pr.map((x) => x.id)).toEqual([A.professionalId]);
  });

  it("A não busca nem edita o cliente de B pelo id", async () => {
    expect(await getCustomer(A.tenantId, B.customerId)).toBeNull();
    expect(await updateCustomer(A.tenantId, B.customerId, { name: "Hackeado" }, A.userId)).toBeNull();
    const still = await getCustomer(B.tenantId, B.customerId);
    expect(still?.name).toBe("Cliente b");
  });

  it("o usuário de A só enxerga os próprios vínculos", async () => {
    const list = await listUserMemberships(A.userId);
    expect(list.map((m) => m.tenantId)).toEqual([A.tenantId]);
  });
});
