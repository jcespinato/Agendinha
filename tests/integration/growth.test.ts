import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/client";
import { appointments, coupons, customers, messages, promotions, reviews } from "@/db/schema";
import { BookingError, createBooking } from "@/server/booking";
import { addPackage, bulkAudience, consumePackageSession, findReview, GrowthError, listPackages, loyaltyStatus, promoPercent, redeemLoyalty, reviewInvite, sendBulk, submitReview } from "@/server/growth";
import { getTenantById, type Tenant } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/** Fase 5: fidelidade, pacotes, avaliações, cupons, promoções, encaixe e envio em massa. */
let F: TenantFixture;
let tenant: Tenant;
const actor = { userId: null };
const NOW = new Date("2031-05-01T12:00:00Z");
// O fixture abre só às segundas, 9h–18h.
const MONDAY = "2031-06-02";

beforeAll(async () => {
  F = await createTenantFixture("grw");
  tenant = (await getTenantById(F.tenantId))!;
});

const book = (minute: number, extra: Partial<Parameters<typeof createBooking>[1]> = {}) =>
  createBooking(tenant, { serviceIds: [F.serviceId], date: MONDAY, minute, name: "Ana Teste", phone: `+55119${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true, ...extra }, NOW);

describe("fidelidade e pacotes", () => {
  it("carimbos contam concluídos e o prêmio zera o cartão", async () => {
    const t = { ...tenant, loyaltyGoal: 2, loyaltyReward: "1 corte" };
    // O fixture tem 1 resgate (para o teste de isolamento); 3 concluídos → 3 − 2 = 1 carimbo.
    for (const m of [600, 660, 720]) {
      const r = await book(m);
      await withTenant(F.tenantId, (tx) => tx.update(appointments).set({ status: "completed", customerId: F.customerId }).where(eq(appointments.id, r.appointmentId)));
    }
    expect((await loyaltyStatus(t, F.customerId))?.stamps).toBe(1);
    await expect(redeemLoyalty(t, F.customerId, actor)).rejects.toBeInstanceOf(GrowthError);
    const r = await book(780);
    await withTenant(F.tenantId, (tx) => tx.update(appointments).set({ status: "completed", customerId: F.customerId }).where(eq(appointments.id, r.appointmentId)));
    expect((await loyaltyStatus(t, F.customerId))?.canRedeem).toBe(true);
    await redeemLoyalty(t, F.customerId, actor);
    expect((await loyaltyStatus(t, F.customerId))?.stamps).toBe(0);
    expect(await loyaltyStatus({ ...tenant, loyaltyGoal: 0 }, F.customerId)).toBeNull();
  });

  it("pacote não passa do total de sessões", async () => {
    await addPackage(tenant, { customerId: F.customerId, name: "2 cortes", kind: "package", sessionsTotal: 2, priceCents: 9000, validUntil: null }, actor);
    const p = (await listPackages(F.tenantId, F.customerId)).find((x) => x.name === "2 cortes")!;
    await consumePackageSession(tenant, p.id, actor);
    await consumePackageSession(tenant, p.id, actor);
    await expect(consumePackageSession(tenant, p.id, actor)).rejects.toMatchObject({ code: "no_sessions" });
  });
});

describe("avaliações", () => {
  it("convite único por atendimento, resposta uma vez só", async () => {
    const r = await book(840);
    const url = await withTenant(F.tenantId, (tx) => reviewInvite(tx, tenant, r.appointmentId, F.customerId));
    expect(url).toMatch(/\/avaliar\//);
    expect(await withTenant(F.tenantId, (tx) => reviewInvite(tx, tenant, r.appointmentId, F.customerId))).toBeNull();
    const token = url!.split("/").pop()!;
    expect((await findReview(tenant, token))?.answeredAt).toBeNull();
    await expect(submitReview(tenant, token, 6, null)).rejects.toBeInstanceOf(GrowthError);
    await submitReview(tenant, token, 5, "Ótimo!");
    await expect(submitReview(tenant, token, 4, null)).rejects.toMatchObject({ code: "already_answered" });
    const [row] = await withTenant(F.tenantId, (tx) => tx.select().from(reviews).where(eq(reviews.appointmentId, r.appointmentId)));
    expect(row).toMatchObject({ rating: 5, comment: "Ótimo!" });
  });
});

describe("cupons, promoções e encaixe", () => {
  it("cupom dá desconto e respeita o limite de usos; cupom inválido recusa", async () => {
    await withTenant(F.tenantId, (tx) => tx.insert(coupons).values({ tenantId: F.tenantId, code: "DEZ", percent: 10, maxUses: 1 }));
    const r = await book(900, { couponCode: "dez" });
    expect(r.discountCents).toBe(500);
    await expect(book(930, { couponCode: "DEZ" })).rejects.toMatchObject({ code: "invalid_coupon" });
    await expect(book(930, { couponCode: "NAOEXISTE" })).rejects.toBeInstanceOf(BookingError);
  });

  it("promoção do horário vale sozinha; com cupom vale o maior", async () => {
    await withTenant(F.tenantId, (tx) => tx.insert(promotions).values({ tenantId: F.tenantId, weekday: 1, startMinute: 960, endMinute: 1080, percent: 20 }));
    const r = await book(960);
    expect(r.discountCents).toBe(1000);
    expect(promoPercent([{ weekday: 1, startMinute: 960, endMinute: 1080, percent: 20, active: true }], 1, 1079)).toBe(20);
    expect(promoPercent([{ weekday: 1, startMinute: 960, endMinute: 1080, percent: 20, active: true }], 1, 1080)).toBe(0);
  });

  it("encaixe marca fora da jornada, mas nunca por cima de outro cliente", async () => {
    const r = await createBooking(tenant, { serviceIds: [F.serviceId], professionalId: F.professionalId, date: MONDAY, minute: 19 * 60, name: "Encaixe", phone: "+5511911112222", consent: false, origin: "manual", fit: true }, NOW);
    expect(r.appointmentId).toBeTruthy();
    await expect(
      createBooking(tenant, { serviceIds: [F.serviceId], professionalId: F.professionalId, date: MONDAY, minute: 19 * 60 + 10, name: "Outro", phone: "+5511911113333", consent: false, origin: "manual", fit: true }, NOW),
    ).rejects.toMatchObject({ code: "slot_unavailable" });
    // Cliente pela página pública não consegue usar "fit".
    await expect(book(20 * 60, { fit: true, professionalId: F.professionalId })).rejects.toMatchObject({ code: "slot_unavailable" });
  });
});

describe("envio em massa", () => {
  it("só quem aceitou e não saiu; mensagens entram na fila", async () => {
    await withTenant(F.tenantId, async (tx) => {
      await tx.update(customers).set({ messagesConsent: false });
      await tx.insert(customers).values([
        { tenantId: F.tenantId, name: "Aceitou", phone: "+5511955550001", messagesConsent: true },
        { tenantId: F.tenantId, name: "Saiu", phone: "+5511955550002", messagesConsent: true, optedOutAt: new Date() },
      ]);
    });
    const list = await bulkAudience(tenant, "all", null);
    expect(list.map((c) => c.name)).toEqual(["Aceitou"]);
    const r = await sendBulk(tenant, { audience: "all", tag: null, text: "Oi {cliente}, novidade na {negocio}!" }, actor);
    expect(r.queued).toBe(1);
    const msgs = await withTenant(F.tenantId, (tx) => tx.select().from(messages).where(eq(messages.kind, "manual")));
    expect(msgs.some((m) => m.body === `Oi Aceitou, novidade na ${tenant.name}!`)).toBe(true);
  });
});
