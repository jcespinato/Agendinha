import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { coupons, customerPackages, customers } from "@/db/schema";
import { localDateKey } from "@/lib/time";
import { audit } from "./audit";
import { enqueueMessage, missingCustomers } from "./messaging";
import type { Tenant } from "./tenants";

/** Fase 5 (SDD RF-11, RF-17, RF-27–RF-30, RF-47): pacotes, cupons e envio em massa. */

export class GrowthError extends Error {
  constructor(public readonly code: "invalid_coupon" | "not_found" | "invalid" | "no_sessions" | "already_answered") {
    super(code);
  }
}

type Actor = { userId?: string | null };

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
// Cupons e promoções de horário vago
// ---------------------------------------------------------------------------

export const normalizeCode = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

export async function listCoupons(tenantId: string) {
  return withTenant(tenantId, (tx) => tx.select().from(coupons).where(isNull(coupons.deletedAt)).orderBy(desc(coupons.createdAt)));
}

/**
 * Desconto da reserva: só por cupom (a promoção por horário saiu, D-43). O uso do cupom é
 * contado na mesma transação da reserva (com limite de usos atômico).
 */
export async function bookingDiscount(tx: Tx, tenant: Tenant, input: { date: string; minute: number; weekday: number; priceCents: number; couponCode?: string | null }, now = new Date()) {
  let best = { cents: 0, code: null as string | null };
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
      if (await enqueueMessage(tx, { tenant, kind: "manual", toPhone: c.phone, customerId: c.id, body, vars: { cliente: c.name.split(" ")[0], negocio: tenant.name, texto: body }, dedupeKey: `bulk:${batch}:${c.id}`, at: now })) queued++;
    }
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "messages.bulk", entity: "message", after: { audience: input.audience, tag: input.tag, queued } });
  });
  return { queued, batch };
}
