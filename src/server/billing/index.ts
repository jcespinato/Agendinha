import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { platformDb } from "@/db/client";
import { invoices, messages, subscriptions, tenants } from "@/db/schema";
import { localDateKey } from "@/lib/time";
import { DEFAULT_PLAN, isPlan, planPriceCents, type Plan } from "@/lib/plans";
import { setTenantStatus, type Tenant } from "../tenants";
import { ManualBillingProvider } from "./manual";
import type { BillingProvider } from "./provider";

export type { BillingProvider } from "./provider";

let override: BillingProvider | null = null;
export function setBillingProvider(p: BillingProvider | null) {
  override = p;
}
export function billing(): BillingProvider {
  if (override) return override;
  // Só o manual por enquanto; BILLING_PROVIDER=asaas|mercadopago entra quando houver credenciais.
  return new ManualBillingProvider();
}

/** Preço mensal do plano do negócio (D-56). */
export const priceCents = (plan: string = DEFAULT_PLAN) => planPriceCents(isPlan(plan) ? plan : DEFAULT_PLAN);

/** Troca o plano do negócio e o valor das próximas faturas (fatura já aberta não muda). */
export async function setTenantPlan(tenantId: string, plan: Plan) {
  const db = platformDb();
  await db.update(tenants).set({ plan, updatedAt: new Date() }).where(eq(tenants.id, tenantId));
  await db.update(subscriptions).set({ priceCents: planPriceCents(plan) }).where(eq(subscriptions.tenantId, tenantId));
}
/** Dias antes do fim do período em que a fatura é gerada. */
export const INVOICE_AHEAD_DAYS = 5;
/** Dias depois do vencimento até o bloqueio automático. */
export const GRACE_DAYS = 7;
export const DELETE_AFTER_DAYS = 60;

const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + n);
  return r;
};
const days = (n: number) => n * 864e5;

export async function ensureSubscription(tenant: Tenant) {
  const db = platformDb();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.tenantId, tenant.id));
  if (sub) return sub;
  const end = tenant.trialEndsAt ?? new Date(tenant.createdAt.getTime() + days(Number(process.env.TRIAL_DAYS ?? 7)));
  const [created] = await db
    .insert(subscriptions)
    .values({ tenantId: tenant.id, priceCents: priceCents(tenant.plan), currentPeriodEnd: end, provider: billing().name })
    .onConflictDoNothing()
    .returning();
  return created ?? (await db.select().from(subscriptions).where(eq(subscriptions.tenantId, tenant.id)))[0];
}

/**
 * Ciclo diário (RF-32): gera a fatura do próximo mês 5 dias antes do fim do período, marca
 * inadimplente no dia seguinte ao vencimento e bloqueia depois da carência. Apaga de vez os
 * negócios com exclusão pedida há mais de 60 dias. Idempotente.
 */
export async function runBillingCycle(now = new Date()) {
  const db = platformDb();
  const result = { invoices: 0, pastDue: 0, suspended: 0, deleted: 0 };
  const all = await db.select().from(tenants).where(isNull(tenants.deletedAt));
  for (const tenant of all) {
    if (tenant.deletionRequestedAt) continue;
    const sub = await ensureSubscription(tenant);
    if (sub.cancelledAt) continue;
    const tz = tenant.timezone;
    const today = localDateKey(now, tz);
    const open = await db.select().from(invoices).where(and(eq(invoices.tenantId, tenant.id), eq(invoices.status, "open"))).orderBy(asc(invoices.dueDate));
    if (!open.length && sub.currentPeriodEnd.getTime() - now.getTime() <= days(INVOICE_AHEAD_DAYS)) {
      if (await createInvoice(tenant, sub.currentPeriodEnd, sub.priceCents)) result.invoices++;
      continue;
    }
    const oldest = open[0];
    if (!oldest || oldest.dueDate >= today) continue;
    const lateDays = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${oldest.dueDate}T12:00:00Z`)) / 864e5);
    if (lateDays > GRACE_DAYS && tenant.status !== "suspended") {
      await setTenantStatus(tenant.id, "suspended", null);
      result.suspended++;
    } else if (lateDays <= GRACE_DAYS && (tenant.status === "active" || tenant.status === "trial")) {
      await setTenantStatus(tenant.id, "past_due", null);
      result.pastDue++;
    }
  }
  const expired = await db
    .delete(tenants)
    .where(and(isNotNull(tenants.deletionRequestedAt), lt(tenants.deletionRequestedAt, new Date(now.getTime() - days(DELETE_AFTER_DAYS)))))
    .returning({ id: tenants.id });
  result.deleted = expired.length;
  return result;
}

async function createInvoice(tenant: Tenant, periodStart: Date, amountCents: number) {
  const db = platformDb();
  const dueDate = localDateKey(periodStart, tenant.timezone);
  const [inv] = await db
    .insert(invoices)
    .values({ tenantId: tenant.id, amountCents, dueDate, periodStart, periodEnd: addMonths(periodStart, 1), provider: billing().name })
    .onConflictDoNothing()
    .returning();
  if (!inv) return null;
  const charge = await billing().createCharge({ id: inv.id, tenantId: tenant.id, tenantName: tenant.name, amountCents, dueDate, email: tenant.email });
  await db.update(invoices).set({ paymentUrl: charge.paymentUrl, providerRef: charge.providerRef, note: charge.instructions }).where(eq(invoices.id, inv.id));
  return inv;
}

/** Baixa da fatura (manual pelo /admin ou pelo webhook do gateway): estende o período e reativa. */
export async function markInvoicePaid(invoiceId: string, actorUserId: string | null, paidAt = new Date()) {
  const db = platformDb();
  const [inv] = await db.update(invoices).set({ status: "paid", paidAt }).where(and(eq(invoices.id, invoiceId), eq(invoices.status, "open"))).returning();
  if (!inv) return null;
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.tenantId, inv.tenantId));
  const end = sub && sub.currentPeriodEnd > inv.periodEnd ? sub.currentPeriodEnd : inv.periodEnd;
  await db.update(subscriptions).set({ currentPeriodEnd: end }).where(eq(subscriptions.tenantId, inv.tenantId));
  const stillOpen = await db.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, inv.tenantId), eq(invoices.status, "open"), lt(invoices.dueDate, localDateKey(paidAt))));
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, inv.tenantId));
  if (tenant && !tenant.deletionRequestedAt && !stillOpen.length && tenant.status !== "active") await setTenantStatus(tenant.id, "active", actorUserId);
  return inv;
}

/** Cria na hora a fatura do período atual (ex.: o empreendedor quer pagar antes do fim do teste). */
export async function invoiceNow(tenant: Tenant) {
  const sub = await ensureSubscription(tenant);
  const [open] = await platformDb().select().from(invoices).where(and(eq(invoices.tenantId, tenant.id), eq(invoices.status, "open")));
  return open ?? (await createInvoice(tenant, sub.currentPeriodEnd, sub.priceCents));
}

export async function listInvoices(tenantId: string) {
  return platformDb().select().from(invoices).where(eq(invoices.tenantId, tenantId)).orderBy(desc(invoices.dueDate));
}

export async function getSubscription(tenantId: string) {
  const [sub] = await platformDb().select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId));
  return sub ?? null;
}

/** Números do /admin (RF-31): ativos, MRR, churn de 30 dias, uso de mensagens. */
export async function platformMetrics(now = new Date()) {
  const db = platformDb();
  const all = await db.select({ id: tenants.id, plan: tenants.plan, status: tenants.status, suspendedAt: tenants.suspendedAt, deletion: tenants.deletionRequestedAt }).from(tenants).where(isNull(tenants.deletedAt));
  const subs = await db.select().from(subscriptions);
  const priceBy = new Map(subs.map((s) => [s.tenantId, s.priceCents]));
  const count = (s: string) => all.filter((t) => t.status === s && !t.deletion).length;
  const active = all.filter((t) => t.status === "active" && !t.deletion);
  const mrr = active.reduce((s, t) => s + (priceBy.get(t.id) ?? priceCents(t.plan)), 0);
  const since = new Date(now.getTime() - days(30));
  const lost = all.filter((t) => (t.status === "suspended" && t.suspendedAt && t.suspendedAt > since) || (t.deletion && t.deletion > since)).length;
  const base = active.length + lost;
  const [{ received }] = await db
    .select({ received: sql<number>`coalesce(sum(${invoices.amountCents}),0)::int` })
    .from(invoices)
    .where(and(eq(invoices.status, "paid"), sql`${invoices.paidAt} > ${since}`));
  // Mensagens: tabela com RLS; a contagem por negócio é feita negócio a negócio.
  return { total: all.length, active: active.length, trial: count("trial"), pastDue: count("past_due"), suspended: count("suspended"), deleting: all.filter((t) => t.deletion).length, mrrCents: mrr, churn30: base ? lost / base : 0, received30Cents: Number(received) };
}

export async function messagesLast30(tenantIds: string[], now = new Date()) {
  const { withTenant } = await import("@/db/client");
  const out = new Map<string, number>();
  for (const id of tenantIds) {
    const [{ n }] = await withTenant(id, (tx) =>
      tx.select({ n: sql<number>`count(*)::int` }).from(messages).where(and(inArray(messages.status, ["sent"]), sql`${messages.createdAt} > ${new Date(now.getTime() - days(30))}`)),
    );
    out.set(id, Number(n));
  }
  return out;
}
