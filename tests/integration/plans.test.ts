import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { messages, subscriptions } from "@/db/schema";
import { createBooking } from "@/server/booking";
import { ensureSubscription, setTenantPlan } from "@/server/billing";
import { runScheduledAutomations } from "@/server/messaging";
import { monthlyMessageCount, professionalQuota } from "@/server/plan";
import { getTenantById, type Tenant } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

let F: TenantFixture;
const NOW = new Date("2030-01-01T12:00:00Z");
const tenantNow = async (): Promise<Tenant> => (await getTenantById(F.tenantId))!;

beforeAll(async () => {
  F = await createTenantFixture("plan");
});

describe("planos (D-56)", () => {
  it("negócio novo é Profissional, e a troca muda o preço da mensalidade", async () => {
    const t = await tenantNow();
    expect(t.plan).toBe("profissional");
    expect((await ensureSubscription(t)).priceCents).toBe(6990);
    await setTenantPlan(t.id, "essencial");
    const [sub] = await platformDb().select().from(subscriptions).where(eq(subscriptions.tenantId, t.id));
    expect(sub.priceCents).toBe(3990);
    expect((await tenantNow()).plan).toBe("essencial");
  });

  it("Essencial não gera lembrete automático; Profissional gera", async () => {
    await setTenantPlan(F.tenantId, "essencial");
    let t = await tenantNow();
    await createBooking(t, { serviceIds: [F.serviceId], date: "2030-01-07", minute: 600, name: "Ana", phone: "+5511977000001", consent: true }, NOW);
    const later = new Date("2030-01-06T14:00:00Z"); // véspera, dentro das 24h
    expect(await runScheduledAutomations(t, later)).toBe(0);
    expect((await withTenant(F.tenantId, (tx) => tx.select().from(messages))).map((m) => m.kind).filter((k) => k !== "test")).toEqual([]);

    await setTenantPlan(F.tenantId, "profissional");
    t = await tenantNow();
    expect(await runScheduledAutomations(t, later)).toBeGreaterThan(0);
    expect(await monthlyMessageCount(F.tenantId)).toBeGreaterThan(0);
  });

  it("limite de profissionais por plano", async () => {
    await setTenantPlan(F.tenantId, "essencial");
    expect(await professionalQuota(await tenantNow())).toMatchObject({ used: 1, max: 1, full: true });
    await setTenantPlan(F.tenantId, "profissional");
    expect(await professionalQuota(await tenantNow())).toMatchObject({ used: 1, max: 3, full: false });
  });
});
