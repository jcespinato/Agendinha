import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { auditLog, customers, invoices, messages, subscriptions, tenants } from "@/db/schema";
import * as customerByIdRoute from "@/app/api/v1/customers/[id]/route";
import { ensureSubscription, listInvoices, markInvoicePaid, platformMetrics, runBillingCycle } from "@/server/billing";
import { anonymizeCustomer, exportCustomerData } from "@/server/repo/customers";
import { getTenantById } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/** Fase 4: mensalidade (fatura → inadimplente → bloqueio → pago reativa), exclusão em 90 dias, LGPD e CSRF. */
let F: TenantFixture;

beforeAll(async () => {
  F = await createTenantFixture("plat");
});

describe("mensalidade", () => {
  it("fatura 5 dias antes, inadimplente depois do vencimento, bloqueio após 7 dias e reativação ao pagar", async () => {
    const t0 = (await getTenantById(F.tenantId))!;
    await ensureSubscription(t0);
    const end = new Date("2031-06-10T15:00:00Z");
    await platformDb().update(subscriptions).set({ currentPeriodEnd: end }).where(eq(subscriptions.tenantId, F.tenantId));

    await runBillingCycle(new Date("2031-06-01T12:00:00Z"));
    expect(await listInvoices(F.tenantId)).toHaveLength(0);

    await runBillingCycle(new Date("2031-06-06T12:00:00Z"));
    await runBillingCycle(new Date("2031-06-06T13:00:00Z"));
    const inv = await listInvoices(F.tenantId);
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ status: "open", dueDate: "2031-06-10" });
    expect(inv[0].note).toBeTruthy();

    await runBillingCycle(new Date("2031-06-12T12:00:00Z"));
    expect((await getTenantById(F.tenantId))!.status).toBe("past_due");

    await runBillingCycle(new Date("2031-06-19T12:00:00Z"));
    expect((await getTenantById(F.tenantId))!.status).toBe("suspended");

    await markInvoicePaid(inv[0].id, null, new Date("2031-06-19T13:00:00Z"));
    expect((await getTenantById(F.tenantId))!.status).toBe("active");
    const [sub] = await platformDb().select().from(subscriptions).where(eq(subscriptions.tenantId, F.tenantId));
    expect(sub.currentPeriodEnd.toISOString().slice(0, 10)).toBe("2031-07-10");
    expect(await markInvoicePaid(inv[0].id, null)).toBeNull(); // segunda baixa não faz nada

    const m = await platformMetrics();
    expect(m.active).toBeGreaterThanOrEqual(1);
    expect(m.mrrCents).toBeGreaterThan(0);
  });

  it("exclusão pedida apaga tudo depois de 90 dias", async () => {
    const G = await createTenantFixture("del");
    await platformDb().update(tenants).set({ deletionRequestedAt: new Date("2031-01-01T00:00:00Z") }).where(eq(tenants.id, G.tenantId));
    await runBillingCycle(new Date("2031-03-15T00:00:00Z"));
    expect(await getTenantById(G.tenantId)).not.toBeNull();
    await runBillingCycle(new Date("2031-04-02T00:00:00Z"));
    expect(await getTenantById(G.tenantId)).toBeNull();
    expect(await platformDb().select().from(invoices).where(eq(invoices.tenantId, G.tenantId))).toHaveLength(0);
  });
});

describe("LGPD", () => {
  it("exporta os dados e anonimiza mantendo os valores", async () => {
    const data = await exportCustomerData(F.tenantId, F.customerId);
    expect(data?.cliente.nome).toBe("Cliente plat");
    expect(data?.agendamentos.length).toBeGreaterThan(0);
    await anonymizeCustomer(F.tenantId, F.customerId, F.userId);
    const [c] = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.id, F.customerId)));
    expect(c.name).toBe("Cliente anonimizado");
    expect(c.phone).toMatch(/^\+999/);
    const msgs = await withTenant(F.tenantId, (tx) => tx.select().from(messages).where(eq(messages.customerId, F.customerId)));
    expect(msgs.every((m) => m.body === "[apagado]")).toBe(true);
    const logs = await withTenant(F.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, "customer.anonymize")));
    expect(logs).toHaveLength(1);
  });
});

describe("CSRF", () => {
  it("escrita com cookie vinda de outro site é recusada", async () => {
    const res = await customerByIdRoute.PATCH(
      new Request(`http://localhost/api/v1/customers/${F.customerId}`, { method: "PATCH", headers: { cookie: F.cookie, origin: "https://mal.exemplo", host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ notes: "x" }) }),
      { params: Promise.resolve({ id: F.customerId }) },
    );
    expect(res.status).toBe(403);
  });
});
