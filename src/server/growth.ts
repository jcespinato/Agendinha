import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { appointments, coupons, customerPackages, customers, galleryPhotos, loyaltyRedemptions, promotions, reviews } from "@/db/schema";
import { localDateKey } from "@/lib/time";
import { audit } from "./audit";
import { enqueueMessage, missingCustomers } from "./messaging";
import type { Tenant } from "./tenants";

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Fase 5 (SDD RF-11, RF-17, RF-27–RF-30, RF-47): fidelidade, pacotes, avaliações, galeria, cupons, promoções e envio em massa. */

export class GrowthError extends Error {
  constructor(public readonly code: "invalid_coupon" | "not_found" | "invalid" | "no_sessions" | "not_enough_stamps" | "already_answered") {
    super(code);
  }
}

type Actor = { userId?: string | null };

// ---------------------------------------------------------------------------
// Fidelidade (carimbos)
// ---------------------------------------------------------------------------

export async function loyaltyStatus(tenant: Tenant, customerId: string) {
  if (!tenant.loyaltyGoal) return null;
  return withTenant(tenant.id, async (tx) => {
    const [{ done }] = await tx
      .select({ done: sql<number>`count(*)::int` })
      .from(appointments)
      .where(and(eq(appointments.customerId, customerId), eq(appointments.status, "completed"), isNull(appointments.deletedAt)));
    const [{ used }] = await tx
      .select({ used: sql<number>`count(*)::int` })
      .from(loyaltyRedemptions)
      .where(and(eq(loyaltyRedemptions.customerId, customerId), isNull(loyaltyRedemptions.deletedAt)));
    const stamps = Number(done) - Number(used) * tenant.loyaltyGoal;
    return { goal: tenant.loyaltyGoal, reward: tenant.loyaltyReward ?? "", stamps: Math.max(0, stamps), canRedeem: stamps >= tenant.loyaltyGoal, redeemed: Number(used) };
  });
}

export async function redeemLoyalty(tenant: Tenant, customerId: string, actor: Actor) {
  const s = await loyaltyStatus(tenant, customerId);
  if (!s?.canRedeem) throw new GrowthError("not_enough_stamps");
  await withTenant(tenant.id, async (tx) => {
    const [row] = await tx.insert(loyaltyRedemptions).values({ tenantId: tenant.id, customerId, note: tenant.loyaltyReward }).returning({ id: loyaltyRedemptions.id });
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "loyalty.redeem", entity: "customer", entityId: customerId, after: { redemption: row.id } });
  });
}

// ---------------------------------------------------------------------------
// Pacotes e mensalidade do cliente
// ---------------------------------------------------------------------------

export async function listPackages(tenantId: string, customerId: string) {
  return withTenant(tenantId, (tx) =>
    tx.select().from(customerPackages).where(and(eq(customerPackages.customerId, customerId), isNull(customerPackages.deletedAt))).orderBy(desc(customerPackages.createdAt)),
  );
}

export async function addPackage(tenant: Tenant, p: { customerId: string; name: string; kind: "package" | "monthly"; sessionsTotal: number; priceCents: number; validUntil: string | null }, actor: Actor) {
  if (p.sessionsTotal < 1 || p.sessionsTotal > 100 || p.priceCents < 0) throw new GrowthError("invalid");
  await withTenant(tenant.id, async (tx) => {
    const [row] = await tx.insert(customerPackages).values({ tenantId: tenant.id, ...p }).returning({ id: customerPackages.id });
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "package.create", entity: "customer_package", entityId: row.id, after: p });
  });
}

/** Usa uma sessão do pacote (atômico: não passa do total). */
export async function consumePackageSession(tenant: Tenant, packageId: string, actor: Actor) {
  return withTenant(tenant.id, async (tx) => {
    const [row] = await tx
      .update(customerPackages)
      .set({ sessionsUsed: sql`${customerPackages.sessionsUsed} + 1` })
      .where(and(eq(customerPackages.id, packageId), isNull(customerPackages.deletedAt), sql`${customerPackages.sessionsUsed} < ${customerPackages.sessionsTotal}`))
      .returning();
    if (!row) throw new GrowthError("no_sessions");
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "package.use", entity: "customer_package", entityId: packageId, after: { used: row.sessionsUsed } });
    return row;
  });
}

// ---------------------------------------------------------------------------
// Avaliações (convite pós-atendimento) e galeria
// ---------------------------------------------------------------------------

/** Cria (uma vez por atendimento) o convite de avaliação e devolve o link. */
export async function reviewInvite(tx: Tx, tenant: Tenant, appointmentId: string, customerId: string) {
  const token = randomBytes(16).toString("base64url");
  const rows = await tx.insert(reviews).values({ tenantId: tenant.id, appointmentId, customerId, tokenHash: hashToken(token) }).onConflictDoNothing().returning({ id: reviews.id });
  if (!rows.length) return null;
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  return `${base}/${tenant.slug}/avaliar/${token}`;
}

export async function findReview(tenant: Tenant, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  return withTenant(tenant.id, async (tx) => {
    const [r] = await tx
      .select({ id: reviews.id, rating: reviews.rating, comment: reviews.comment, answeredAt: reviews.answeredAt, startsAt: appointments.startsAt, customerName: customers.name })
      .from(reviews)
      .innerJoin(appointments, eq(appointments.id, reviews.appointmentId))
      .innerJoin(customers, eq(customers.id, reviews.customerId))
      .where(eq(reviews.tokenHash, hashToken(token)));
    return r ?? null;
  });
}

export async function submitReview(tenant: Tenant, token: string, rating: number, comment: string | null) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new GrowthError("invalid");
  return withTenant(tenant.id, async (tx) => {
    const [r] = await tx
      .update(reviews)
      .set({ rating, comment: comment?.trim().slice(0, 600) || null, answeredAt: new Date() })
      .where(and(eq(reviews.tokenHash, hashToken(token)), isNull(reviews.answeredAt)))
      .returning({ id: reviews.id });
    if (!r) throw new GrowthError("already_answered");
    return r.id;
  });
}

export async function listReviews(tenantId: string, opts: { publicOnly?: boolean; limit?: number } = {}) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({ id: reviews.id, rating: reviews.rating, comment: reviews.comment, answeredAt: reviews.answeredAt, hidden: reviews.hidden, customerName: customers.name })
      .from(reviews)
      .innerJoin(customers, eq(customers.id, reviews.customerId))
      .where(and(sql`${reviews.answeredAt} is not null`, opts.publicOnly ? eq(reviews.hidden, false) : undefined))
      .orderBy(desc(reviews.answeredAt))
      .limit(opts.limit ?? 50),
  );
}

export async function reviewSummary(tenantId: string) {
  const [r] = await withTenant(tenantId, (tx) =>
    tx
      .select({ avg: sql<number>`coalesce(avg(${reviews.rating}),0)::float`, n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(and(sql`${reviews.answeredAt} is not null`, eq(reviews.hidden, false))),
  );
  return { average: Number(r.avg), count: Number(r.n) };
}

export async function setReviewHidden(tenant: Tenant, id: string, hidden: boolean, actor: Actor) {
  await withTenant(tenant.id, async (tx) => {
    await tx.update(reviews).set({ hidden }).where(eq(reviews.id, id));
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "review.hide", entity: "review", entityId: id, after: { hidden } });
  });
}

export async function listGallery(tenantId: string) {
  return withTenant(tenantId, (tx) => tx.select().from(galleryPhotos).where(isNull(galleryPhotos.deletedAt)).orderBy(asc(galleryPhotos.sortOrder), desc(galleryPhotos.createdAt)));
}

// ---------------------------------------------------------------------------
// Cupons e promoções de horário vago
// ---------------------------------------------------------------------------

export const normalizeCode = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

export async function listCoupons(tenantId: string) {
  return withTenant(tenantId, (tx) => tx.select().from(coupons).where(isNull(coupons.deletedAt)).orderBy(desc(coupons.createdAt)));
}

export async function listPromotions(tenantId: string, opts: { activeOnly?: boolean } = {}) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(promotions)
      .where(and(isNull(promotions.deletedAt), opts.activeOnly ? eq(promotions.active, true) : undefined))
      .orderBy(asc(promotions.weekday), asc(promotions.startMinute)),
  );
}

/** Percentual da promoção que vale para o início escolhido (0 se nenhuma). */
export function promoPercent(list: { weekday: number; startMinute: number; endMinute: number; percent: number; active: boolean }[], weekday: number, minute: number) {
  return list.filter((p) => p.active && p.weekday === weekday && minute >= p.startMinute && minute < p.endMinute).reduce((m, p) => Math.max(m, p.percent), 0);
}

/**
 * Desconto da reserva: o maior entre a promoção do horário e o cupom. O uso do cupom é
 * contado na mesma transação da reserva (com limite de usos atômico).
 */
export async function bookingDiscount(tx: Tx, tenant: Tenant, input: { date: string; minute: number; weekday: number; priceCents: number; couponCode?: string | null }, now = new Date()) {
  const promos = await tx.select().from(promotions).where(and(isNull(promotions.deletedAt), eq(promotions.active, true)));
  const promo = promoPercent(promos, input.weekday, input.minute);
  let best = { cents: Math.round((input.priceCents * promo) / 100), code: promo ? `PROMO${promo}` : null as string | null };
  const code = input.couponCode ? normalizeCode(input.couponCode) : "";
  if (code) {
    const today = localDateKey(now, tenant.timezone);
    const [c] = await tx
      .update(coupons)
      .set({ uses: sql`${coupons.uses} + 1` })
      .where(
        and(
          eq(coupons.code, code),
          eq(coupons.active, true),
          isNull(coupons.deletedAt),
          sql`(${coupons.validUntil} is null or ${coupons.validUntil} >= ${today})`,
          sql`(${coupons.maxUses} is null or ${coupons.uses} < ${coupons.maxUses})`,
        ),
      )
      .returning();
    if (!c) throw new GrowthError("invalid_coupon");
    const cents = Math.min(input.priceCents, c.percent ? Math.round((input.priceCents * c.percent) / 100) : (c.amountCents ?? 0));
    if (cents >= best.cents) best = { cents, code };
  }
  return best;
}

// ---------------------------------------------------------------------------
// Envio em massa (RF-47): só quem aceitou, sem quem saiu; a fila respeita silêncio e limites.
// ---------------------------------------------------------------------------

export type Audience = "all" | "missing" | "tag";
export const BULK_MAX = 300;

export async function bulkAudience(tenant: Tenant, audience: Audience, tag: string | null, now = new Date()) {
  return withTenant(tenant.id, async (tx) => {
    if (audience === "missing") return (await missingCustomers(tx, 30, now)).filter((c) => c.consent && !c.optedOutAt).map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
    return tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone })
      .from(customers)
      .where(
        and(
          isNull(customers.deletedAt),
          eq(customers.messagesConsent, true),
          isNull(customers.optedOutAt),
          eq(customers.blocked, false),
          audience === "tag" && tag ? sql`${tag} = any(${customers.tags})` : undefined,
        ),
      )
      .orderBy(asc(customers.name));
  });
}

export async function sendBulk(tenant: Tenant, input: { audience: Audience; tag: string | null; text: string }, actor: Actor, now = new Date()) {
  const text = input.text.trim();
  if (text.length < 5 || text.length > 1000) throw new GrowthError("invalid");
  const list = (await bulkAudience(tenant, input.audience, input.tag, now)).slice(0, BULK_MAX);
  const batch = randomBytes(6).toString("hex");
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  let queued = 0;
  await withTenant(tenant.id, async (tx) => {
    for (const c of list) {
      const body = text.replace(/\{cliente\}/g, c.name.split(" ")[0]).replace(/\{negocio\}/g, tenant.name).replace(/\{agendar\}/g, `${base}/${tenant.slug}`);
      if (await enqueueMessage(tx, { tenant, kind: "manual", toPhone: c.phone, customerId: c.id, body, dedupeKey: `bulk:${batch}:${c.id}`, at: now })) queued++;
    }
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "messages.bulk", entity: "message", after: { audience: input.audience, tag: input.tag, queued } });
  });
  return { queued, batch };
}
