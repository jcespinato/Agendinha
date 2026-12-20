import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, customers, messages, products, professionals, services } from "@/db/schema";
import { zonedDateTimeToUtc } from "@/lib/time";
import {
  addProductToComanda,
  cashReport,
  commissionReport,
  customerBalance,
  FinanceError,
  loadComanda,
  receivables,
  receiveBalance,
  registerPayment,
  removePayment,
  removeProductFromComanda,
  setComandaDetails,
} from "@/server/finance";
import { chargeKindFor, chargeNow, runScheduledAutomations } from "@/server/messaging";
import { statsReport } from "@/server/stats";
import { getTenantById, type Tenant } from "@/server/tenants";
import { createTenantFixture, enableAllAutomations, type TenantFixture } from "./fixtures";

/** Fase 3: comanda, pagamentos, a receber, cobranças e o fechamento de comissão (planilha de referência). */
let F: TenantFixture;
let tenant: Tenant;
let barbaId: string;
let productId: string;
const actor = { userId: null };

async function appt(date: string, minute: number, serviceIds: { id: string; price: number }[], status: "completed" | "cancelled" | "confirmed" = "completed") {
  const tz = tenant.timezone;
  const startsAt = zonedDateTimeToUtc(date, minute, tz);
  const total = serviceIds.reduce((s, x) => s + x.price, 0);
  return withTenant(tenant.id, async (tx) => {
    const [a] = await tx
      .insert(appointments)
      .values({ tenantId: tenant.id, customerId: F.customerId, professionalId: F.professionalId, startsAt, endsAt: new Date(startsAt.getTime() + 30 * 60_000), blockEndsAt: new Date(startsAt.getTime() + 30 * 60_000), status, totalCents: total })
      .returning({ id: appointments.id });
    for (const [i, s] of serviceIds.entries()) await tx.insert(appointmentItems).values({ tenantId: tenant.id, appointmentId: a.id, serviceId: s.id, name: `s${i}`, priceCents: s.price, durationMinutes: 30, sortOrder: i });
    return a.id;
  });
}

beforeAll(async () => {
  F = await createTenantFixture("fin");
  await enableAllAutomations(F.tenantId);
  tenant = (await getTenantById(F.tenantId))!;
  await withTenant(F.tenantId, async (tx) => {
    await tx.update(professionals).set({ commissionBps: 4000 }).where(eq(professionals.id, F.professionalId));
    const [b] = await tx.insert(services).values({ tenantId: F.tenantId, name: "Barba", durationMinutes: 30, priceCents: 3000, commissionBps: 5000 }).returning();
    barbaId = b.id;
    const [p] = await tx.insert(products).values({ tenantId: F.tenantId, name: "Óleo", priceCents: 2000, stock: 2, commissionBps: 1000 }).returning();
    productId = p.id;
  });
});

describe("comanda e pagamentos", () => {
  it("pagamento parcial, saldo em um toque, estorno e cortesia", async () => {
    const id = await appt("2031-02-03", 600, [{ id: F.serviceId, price: 5000 }]);
    let c = (await loadComanda(tenant, id))!;
    expect(c.grand).toBe(5000);
    expect(c.paymentStatus).toBe("unpaid");

    const r1 = await registerPayment(tenant, id, { amountCents: 2000, method: "pix" }, actor);
    expect(r1.status).toBe("partial");
    expect(await customerBalance(tenant, F.customerId)).toBeGreaterThanOrEqual(3000);

    const r2 = await receiveBalance(tenant, id, "cash", actor);
    expect(r2.status).toBe("paid");
    c = (await loadComanda(tenant, id))!;
    expect(c.balance).toBe(0);
    expect(c.payments.map((p) => p.amountCents)).toEqual([2000, 3000]);

    await removePayment(tenant, c.payments[1].id, actor);
    c = (await loadComanda(tenant, id))!;
    expect(c.paymentStatus).toBe("partial");

    await setComandaDetails(tenant, id, { discountCents: 0, tipCents: 0, payDueDate: null, paymentNote: null, courtesy: true }, actor);
    c = (await loadComanda(tenant, id))!;
    expect(c.paymentStatus).toBe("courtesy");
    expect(c.balance).toBe(0);
    await expect(registerPayment(tenant, id, { amountCents: 0, method: "pix" }, actor)).rejects.toBeInstanceOf(FinanceError);
  });

  it("produto na comanda baixa o estoque; sem estoque recusa; remover devolve", async () => {
    const id = await appt("2031-02-03", 660, [{ id: F.serviceId, price: 5000 }]);
    await addProductToComanda(tenant, id, productId, 2, actor);
    await expect(addProductToComanda(tenant, id, productId, 1, actor)).rejects.toMatchObject({ code: "no_stock" });
    let c = (await loadComanda(tenant, id))!;
    expect(c.productsCents).toBe(4000);
    expect(c.grand).toBe(9000);
    await removeProductFromComanda(tenant, c.products[0].id, actor);
    c = (await loadComanda(tenant, id))!;
    expect(c.grand).toBe(5000);
    expect(c.catalog.find((p) => p.id === productId)?.stock).toBe(2);
  });

  it("A receber agrupa por vencimento", async () => {
    const now = new Date("2031-02-10T15:00:00Z");
    const late = await appt("2031-02-04", 600, [{ id: F.serviceId, price: 5000 }]);
    const dueToday = await appt("2031-02-04", 660, [{ id: F.serviceId, price: 5000 }]);
    await setComandaDetails(tenant, late, { discountCents: 0, tipCents: 0, payDueDate: "2031-02-07", paymentNote: null, courtesy: false }, actor);
    await setComandaDetails(tenant, dueToday, { discountCents: 0, tipCents: 0, payDueDate: "2031-02-10", paymentNote: null, courtesy: false }, actor);
    const list = await receivables(tenant, now);
    expect(list.find((r) => r.appointmentId === late)?.group).toBe("overdue");
    expect(list.find((r) => r.appointmentId === dueToday)?.group).toBe("today");
  });

  it("cobrar abre o WhatsApp do próprio empreendedor com o valor e o Pix, sem fila", async () => {
    const now = new Date("2031-02-10T15:00:00Z");
    const r = await chargeNow({ ...tenant, pixKey: "pix@teste.dev" }, F.customerId, now);
    expect(r?.queued).toBe(false);
    expect(r?.link).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    expect(r?.body).toContain("pix@teste.dev");
    expect(r?.body).toContain(tenant.name);
    expect(r?.body).toMatch(/R\$\s?\d/);
  });
});

describe("cobranças automáticas", () => {
  const cfg = { everyDays: 3, maxTimes: 3, afterDays: 2 };
  it("regras: 1 dia antes, no dia, atrasado a cada X dias até N vezes, sem data", () => {
    expect(chargeKindFor({ dueDate: "2031-02-11", serviceDate: "2031-02-01" }, "2031-02-10", cfg)).toBe("charge_before");
    expect(chargeKindFor({ dueDate: "2031-02-10", serviceDate: "2031-02-01" }, "2031-02-10", cfg)).toBe("charge_due");
    expect(chargeKindFor({ dueDate: "2031-02-07", serviceDate: "2031-02-01" }, "2031-02-10", cfg)).toBe("charge_overdue");
    expect(chargeKindFor({ dueDate: "2031-02-08", serviceDate: "2031-02-01" }, "2031-02-10", cfg)).toBeNull();
    expect(chargeKindFor({ dueDate: "2031-02-01", serviceDate: "2031-01-01" }, "2031-02-10", cfg)).toBe("charge_overdue"); // 9 dias = 3ª vez
    expect(chargeKindFor({ dueDate: "2031-01-29", serviceDate: "2031-01-01" }, "2031-02-10", cfg)).toBeNull(); // 12 dias = passaria de 3 vezes
    expect(chargeKindFor({ dueDate: null, serviceDate: "2031-02-08" }, "2031-02-10", cfg)).toBe("charge_nodate");
    expect(chargeKindFor({ dueDate: null, serviceDate: "2031-02-07" }, "2031-02-10", cfg)).toBeNull();
  });

  it("uma cobrança por cliente por dia, com a chave Pix; opt-out e 'sem cobrança' não recebem", async () => {
    const now = new Date("2031-02-10T15:00:00Z"); // 12h em São Paulo
    await runScheduledAutomations({ ...tenant, pixKey: "pix@teste.dev" }, now);
    await runScheduledAutomations({ ...tenant, pixKey: "pix@teste.dev" }, now);
    const sent = await withTenant(tenant.id, (tx) => tx.select().from(messages).where(eq(messages.customerId, F.customerId)));
    const charges = sent.filter((m) => m.kind.startsWith("charge"));
    expect(charges).toHaveLength(1);
    expect(charges[0].kind).toBe("charge_overdue");
    expect(charges[0].body).toContain("pix@teste.dev");

    await withTenant(tenant.id, (tx) => tx.update(customers).set({ chargesOff: true }).where(eq(customers.id, F.customerId)));
    await runScheduledAutomations(tenant, new Date("2031-02-13T15:00:00Z"));
    const after = await withTenant(tenant.id, (tx) => tx.select().from(messages).where(eq(messages.customerId, F.customerId)));
    expect(after.filter((m) => m.kind.startsWith("charge"))).toHaveLength(1);
    await withTenant(tenant.id, (tx) => tx.update(customers).set({ chargesOff: false }).where(eq(customers.id, F.customerId)));
  });
});

describe("fechamento de comissão (planilha de referência)", () => {
  it("confere centavo a centavo", async () => {
    // Março/2031. Profissional 40%; Barba tem comissão própria de 50%; Óleo 10%.
    const a1 = await appt("2031-03-03", 600, [{ id: F.serviceId, price: 5000 }]);
    await setComandaDetails(tenant, a1, { discountCents: 0, tipCents: 500, payDueDate: null, paymentNote: null, courtesy: false }, actor);
    const a2 = await appt("2031-03-03", 660, [
      { id: F.serviceId, price: 5000 },
      { id: barbaId, price: 3000 },
    ]);
    await addProductToComanda(tenant, a2, productId, 1, actor);
    await setComandaDetails(tenant, a2, { discountCents: 1000, tipCents: 0, payDueDate: null, paymentNote: null, courtesy: false }, actor);
    await appt("2031-03-03", 720, [{ id: F.serviceId, price: 5000 }], "cancelled");
    await appt("2031-04-10", 600, [{ id: F.serviceId, price: 5000 }]);

    const [row] = (await commissionReport(tenant, "2031-03-01", "2031-03-31")).filter((r) => r.professionalId === F.professionalId);
    // Planilha:
    //  a1: Corte 50,00 × 40% = 20,00 · gorjeta 5,00
    //  a2: bruto 100,00, desconto 10,00 rateado (5,00 / 3,00 / 2,00)
    //      Corte 45,00 × 40% = 18,00 · Barba 27,00 × 50% = 13,50 · Óleo 18,00 × 10% = 1,80
    //  comissão 53,30 + gorjetas 5,00 = 58,30
    expect(row).toMatchObject({ appointments: 2, servicesCents: 13000, productsCents: 2000, discountCents: 1000, commissionCents: 5330, tipsCents: 500, totalCents: 5830 });
  });

  it("caixa conta só o que foi pago, na data do pagamento", async () => {
    const id = await appt("2031-05-05", 600, [{ id: F.serviceId, price: 5000 }]);
    await registerPayment(tenant, id, { amountCents: 5000, method: "debit", paidAt: new Date("2031-05-06T15:00:00Z") }, actor);
    const may5 = await cashReport(tenant, "2031-05-05", "2031-05-05");
    const may6 = await cashReport(tenant, "2031-05-06", "2031-05-06");
    expect(may5.received).toBe(0);
    expect(may6.received).toBe(5000);
    expect(may6.byMethod.debit).toBe(5000);
  });

  it("estatísticas comparam com o período anterior", async () => {
    const r = await statsReport(tenant, "2031-03-01", "2031-03-31");
    expect(r.prev).toEqual({ from: "2031-01-29", to: "2031-02-28" });
    expect(r.current.completed).toBe(2);
    expect(r.current.billedCents).toBe(5500 + 9000);
    expect(r.current.cancelRate).toBeCloseTo(1 / 3);
  });
});
