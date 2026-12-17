import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { appointmentItems, appointmentProducts, appointments, customers, expenses, payments, products, professionals, services } from "@/db/schema";
import { localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { audit } from "./audit";
import type { Tenant } from "./tenants";

/**
 * Financeiro (Fase 3, SDD §5.6). Só controle: o dinheiro vai direto do cliente para o negócio
 * (Pix, dinheiro, maquininha). Aqui se registra o que foi recebido, o que falta e quem deve.
 */

export type PaymentMethod = "pix" | "cash" | "debit" | "credit" | "other";
export const PAYMENT_METHODS: PaymentMethod[] = ["pix", "cash", "debit", "credit", "other"];

export class FinanceError extends Error {
  constructor(public readonly code: "not_found" | "invalid_amount" | "no_stock" | "cancelled") {
    super(code);
  }
}

type Totals = { totalCents: number; productsCents: number; discountCents: number; tipCents: number };
/** Total da comanda: serviços + produtos − desconto + gorjeta (nunca negativo). */
export const grandTotal = (a: Totals) => Math.max(0, a.totalCents + a.productsCents - a.discountCents) + a.tipCents;

export function paymentStatusFor(grand: number, paid: number, courtesy: boolean): "unpaid" | "paid" | "partial" | "courtesy" {
  if (courtesy) return "courtesy";
  if (paid >= grand) return "paid";
  return paid > 0 ? "partial" : "unpaid";
}

/** Recalcula produtos, valor pago e situação de pagamento a partir das linhas. */
async function recompute(tx: Tx, appointmentId: string) {
  const [a] = await tx
    .select({ totalCents: appointments.totalCents, discountCents: appointments.discountCents, tipCents: appointments.tipCents, paymentStatus: appointments.paymentStatus })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!a) throw new FinanceError("not_found");
  const [{ p }] = await tx
    .select({ p: sql<number>`coalesce(sum(${appointmentProducts.unitPriceCents} * ${appointmentProducts.quantity}), 0)::int` })
    .from(appointmentProducts)
    .where(and(eq(appointmentProducts.appointmentId, appointmentId), isNull(appointmentProducts.deletedAt)));
  const [{ paid }] = await tx
    .select({ paid: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
    .from(payments)
    .where(and(eq(payments.appointmentId, appointmentId), isNull(payments.deletedAt)));
  const grand = grandTotal({ ...a, productsCents: p });
  const status = paymentStatusFor(grand, paid, a.paymentStatus === "courtesy");
  await tx.update(appointments).set({ productsCents: p, paidCents: paid, paymentStatus: status }).where(eq(appointments.id, appointmentId));
  return { grand, paid, status };
}

export async function loadComanda(tenant: Tenant, appointmentId: string) {
  return withTenant(tenant.id, async (tx) => {
    const [a] = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        status: appointments.status,
        paymentStatus: appointments.paymentStatus,
        totalCents: appointments.totalCents,
        productsCents: appointments.productsCents,
        discountCents: appointments.discountCents,
        tipCents: appointments.tipCents,
        paidCents: appointments.paidCents,
        payDueDate: appointments.payDueDate,
        paymentNote: appointments.paymentNote,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
        professionalId: professionals.id,
        professionalName: professionals.name,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .where(and(eq(appointments.id, appointmentId), isNull(appointments.deletedAt)));
    if (!a) return null;
    const items = await tx
      .select({ name: appointmentItems.name, priceCents: appointmentItems.priceCents })
      .from(appointmentItems)
      .where(eq(appointmentItems.appointmentId, appointmentId))
      .orderBy(asc(appointmentItems.sortOrder));
    const prods = await tx
      .select({ id: appointmentProducts.id, name: appointmentProducts.name, unitPriceCents: appointmentProducts.unitPriceCents, quantity: appointmentProducts.quantity })
      .from(appointmentProducts)
      .where(and(eq(appointmentProducts.appointmentId, appointmentId), isNull(appointmentProducts.deletedAt)))
      .orderBy(asc(appointmentProducts.createdAt));
    const pays = await tx
      .select({ id: payments.id, amountCents: payments.amountCents, method: payments.method, paidAt: payments.paidAt, note: payments.note })
      .from(payments)
      .where(and(eq(payments.appointmentId, appointmentId), isNull(payments.deletedAt)))
      .orderBy(asc(payments.paidAt));
    const catalog = await tx
      .select({ id: products.id, name: products.name, priceCents: products.priceCents, stock: products.stock })
      .from(products)
      .where(and(isNull(products.deletedAt), eq(products.active, true)))
      .orderBy(asc(products.name));
    const grand = grandTotal(a);
    return { ...a, items, products: prods, payments: pays, catalog, grand, balance: a.paymentStatus === "courtesy" ? 0 : Math.max(0, grand - a.paidCents) };
  });
}

type Actor = { userId?: string | null; origin?: "panel" | "muse" };

async function assertOpen(tx: Tx, appointmentId: string) {
  const [a] = await tx.select({ status: appointments.status }).from(appointments).where(and(eq(appointments.id, appointmentId), isNull(appointments.deletedAt)));
  if (!a) throw new FinanceError("not_found");
  if (a.status === "cancelled") throw new FinanceError("cancelled");
}

export async function addProductToComanda(tenant: Tenant, appointmentId: string, productId: string, quantity: number, actor: Actor) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new FinanceError("invalid_amount");
  return withTenant(tenant.id, async (tx) => {
    await assertOpen(tx, appointmentId);
    // Baixa de estoque atômica: só passa se houver quantidade.
    const [p] = await tx
      .update(products)
      .set({ stock: sql`${products.stock} - ${quantity}` })
      .where(and(eq(products.id, productId), isNull(products.deletedAt), eq(products.active, true), gte(products.stock, quantity)))
      .returning();
    if (!p) {
      const [exists] = await tx.select({ id: products.id }).from(products).where(and(eq(products.id, productId), isNull(products.deletedAt)));
      throw new FinanceError(exists ? "no_stock" : "not_found");
    }
    await tx.insert(appointmentProducts).values({ tenantId: tenant.id, appointmentId, productId, name: p.name, unitPriceCents: p.priceCents, quantity, commissionBps: p.commissionBps });
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "comanda.product_add", entity: "appointment", entityId: appointmentId, after: { productId, quantity } });
    return recompute(tx, appointmentId);
  });
}

export async function removeProductFromComanda(tenant: Tenant, lineId: string, actor: Actor) {
  return withTenant(tenant.id, async (tx) => {
    const [line] = await tx
      .update(appointmentProducts)
      .set({ deletedAt: new Date() })
      .where(and(eq(appointmentProducts.id, lineId), isNull(appointmentProducts.deletedAt)))
      .returning();
    if (!line) throw new FinanceError("not_found");
    await tx.update(products).set({ stock: sql`${products.stock} + ${line.quantity}` }).where(eq(products.id, line.productId));
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "comanda.product_remove", entity: "appointment", entityId: line.appointmentId, after: { lineId } });
    return recompute(tx, line.appointmentId);
  });
}

export async function setComandaDetails(
  tenant: Tenant,
  appointmentId: string,
  d: { discountCents: number; tipCents: number; payDueDate: string | null; paymentNote: string | null; courtesy: boolean },
  actor: Actor,
) {
  if (d.discountCents < 0 || d.tipCents < 0) throw new FinanceError("invalid_amount");
  return withTenant(tenant.id, async (tx) => {
    await assertOpen(tx, appointmentId);
    const [cur] = await tx.select({ paymentStatus: appointments.paymentStatus }).from(appointments).where(eq(appointments.id, appointmentId));
    await tx
      .update(appointments)
      .set({
        discountCents: d.discountCents,
        tipCents: d.tipCents,
        payDueDate: d.payDueDate,
        paymentNote: d.paymentNote,
        // recompute mantém "cortesia" só se marcado; tirar a cortesia volta ao cálculo normal.
        paymentStatus: d.courtesy ? "courtesy" : cur.paymentStatus === "courtesy" ? "unpaid" : cur.paymentStatus,
      })
      .where(eq(appointments.id, appointmentId));
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "comanda.update", entity: "appointment", entityId: appointmentId, after: d });
    return recompute(tx, appointmentId);
  });
}

export async function registerPayment(tenant: Tenant, appointmentId: string, p: { amountCents: number; method: PaymentMethod; note?: string | null; paidAt?: Date }, actor: Actor) {
  if (!Number.isInteger(p.amountCents) || p.amountCents <= 0 || p.amountCents > 100_000_00) throw new FinanceError("invalid_amount");
  if (!PAYMENT_METHODS.includes(p.method)) throw new FinanceError("invalid_amount");
  return withTenant(tenant.id, async (tx) => {
    await assertOpen(tx, appointmentId);
    const [row] = await tx
      .insert(payments)
      .values({ tenantId: tenant.id, appointmentId, amountCents: p.amountCents, method: p.method, note: p.note ?? null, paidAt: p.paidAt ?? new Date(), createdByUserId: actor.userId ?? null })
      .returning({ id: payments.id });
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "payment.create", entity: "payment", entityId: row.id, after: { appointmentId, ...p } });
    return recompute(tx, appointmentId);
  });
}

/** "Recebeu?" em um toque: registra o que falta pagar na forma escolhida. */
export async function receiveBalance(tenant: Tenant, appointmentId: string, method: PaymentMethod, actor: Actor) {
  const c = await loadComanda(tenant, appointmentId);
  if (!c) throw new FinanceError("not_found");
  if (c.balance <= 0) return { grand: c.grand, paid: c.paidCents, status: c.paymentStatus };
  return registerPayment(tenant, appointmentId, { amountCents: c.balance, method }, actor);
}

export async function removePayment(tenant: Tenant, paymentId: string, actor: Actor) {
  return withTenant(tenant.id, async (tx) => {
    const [row] = await tx.update(payments).set({ deletedAt: new Date() }).where(and(eq(payments.id, paymentId), isNull(payments.deletedAt))).returning();
    if (!row) throw new FinanceError("not_found");
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "payment.delete", entity: "payment", entityId: paymentId });
    return recompute(tx, row.appointmentId);
  });
}

// ---------------------------------------------------------------------------
// A receber
// ---------------------------------------------------------------------------

export type Receivable = {
  appointmentId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  chargesOff: boolean;
  startsAt: Date;
  serviceDate: string;
  dueDate: string | null;
  balanceCents: number;
  group: "today" | "overdue" | "nodate" | "upcoming";
};

/** Atendimentos concluídos com saldo em aberto (§5.6), agrupados por vencimento. */
export async function receivables(tenant: Tenant, now = new Date(), tx?: Tx): Promise<Receivable[]> {
  const run = async (t: Tx) => {
    const rows = await t
      .select({
        appointmentId: appointments.id,
        startsAt: appointments.startsAt,
        totalCents: appointments.totalCents,
        productsCents: appointments.productsCents,
        discountCents: appointments.discountCents,
        tipCents: appointments.tipCents,
        paidCents: appointments.paidCents,
        dueDate: appointments.payDueDate,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
        chargesOff: customers.chargesOff,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(isNull(appointments.deletedAt), eq(appointments.status, "completed"), inArray(appointments.paymentStatus, ["unpaid", "partial"])))
      .orderBy(asc(appointments.startsAt));
    const today = localDateKey(now, tenant.timezone);
    return rows
      .map((r) => {
        const balance = grandTotal(r) - r.paidCents;
        const group: Receivable["group"] = !r.dueDate ? "nodate" : r.dueDate === today ? "today" : r.dueDate < today ? "overdue" : "upcoming";
        return { appointmentId: r.appointmentId, customerId: r.customerId, customerName: r.customerName, customerPhone: r.customerPhone, chargesOff: r.chargesOff, startsAt: r.startsAt, serviceDate: localDateKey(r.startsAt, tenant.timezone), dueDate: r.dueDate, balanceCents: balance, group };
      })
      .filter((r) => r.balanceCents > 0);
  };
  return tx ? run(tx) : withTenant(tenant.id, run);
}

export async function customerBalance(tenant: Tenant, customerId: string) {
  const list = await receivables(tenant);
  return list.filter((r) => r.customerId === customerId).reduce((s, r) => s + r.balanceCents, 0);
}

// ---------------------------------------------------------------------------
// Caixa, despesas e lucro
// ---------------------------------------------------------------------------

export async function cashReport(tenant: Tenant, from: string, toInclusive: string) {
  const start = zonedDateTimeToUtc(from, 0, tenant.timezone);
  const end = zonedDateTimeToUtc(toInclusive, 1440, tenant.timezone);
  return withTenant(tenant.id, async (tx) => {
    const pays = await tx
      .select({ id: payments.id, amountCents: payments.amountCents, method: payments.method, paidAt: payments.paidAt, customerName: customers.name })
      .from(payments)
      .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(isNull(payments.deletedAt), gte(payments.paidAt, start), lt(payments.paidAt, end)))
      .orderBy(desc(payments.paidAt));
    const exps = await tx
      .select()
      .from(expenses)
      .where(and(isNull(expenses.deletedAt), gte(expenses.spentOn, from), sql`${expenses.spentOn} <= ${toInclusive}`))
      .orderBy(desc(expenses.spentOn));
    const byMethod = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0])) as Record<PaymentMethod, number>;
    for (const p of pays) byMethod[p.method] += p.amountCents;
    const received = pays.reduce((s, p) => s + p.amountCents, 0);
    const spent = exps.reduce((s, e) => s + e.amountCents, 0);
    return { payments: pays, expenses: exps, byMethod, received, spent, profit: received - spent };
  });
}

export async function addExpense(tenant: Tenant, e: { description: string; category: string | null; amountCents: number; spentOn: string }, actor: Actor) {
  if (!Number.isInteger(e.amountCents) || e.amountCents <= 0) throw new FinanceError("invalid_amount");
  await withTenant(tenant.id, async (tx) => {
    const [row] = await tx.insert(expenses).values({ tenantId: tenant.id, ...e }).returning({ id: expenses.id });
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "expense.create", entity: "expense", entityId: row.id, after: e });
  });
}

export async function removeExpense(tenant: Tenant, id: string, actor: Actor) {
  await withTenant(tenant.id, async (tx) => {
    await tx.update(expenses).set({ deletedAt: new Date() }).where(eq(expenses.id, id));
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, action: "expense.delete", entity: "expense", entityId: id });
  });
}

// ---------------------------------------------------------------------------
// Comissões
// ---------------------------------------------------------------------------

export type CommissionRow = {
  professionalId: string;
  name: string;
  appointments: number;
  servicesCents: number;
  productsCents: number;
  discountCents: number;
  commissionCents: number;
  tipsCents: number;
  totalCents: number;
};

/** Pontos-base → centavos, arredondando meio centavo para cima. */
export const applyBps = (cents: number, bps: number) => Math.round((cents * bps) / 10000);

/**
 * Fechamento por período (RF-24): para cada atendimento concluído, a comissão de cada item é
 * calculada sobre o valor do item já com o desconto rateado (proporcional ao valor do item).
 * Serviço: comissão do serviço, senão a do profissional. Produto: a do produto (congelada na
 * comanda). Gorjeta vai inteira para o profissional. Ver DECISOES D-35.
 */
export async function commissionReport(tenant: Tenant, from: string, toInclusive: string): Promise<CommissionRow[]> {
  const start = zonedDateTimeToUtc(from, 0, tenant.timezone);
  const end = zonedDateTimeToUtc(toInclusive, 1440, tenant.timezone);
  return withTenant(tenant.id, async (tx) => {
    const pros = await tx.select({ id: professionals.id, name: professionals.name, bps: professionals.commissionBps }).from(professionals).where(isNull(professionals.deletedAt)).orderBy(asc(professionals.sortOrder), asc(professionals.name));
    const appts = await tx
      .select({ id: appointments.id, professionalId: appointments.professionalId, discountCents: appointments.discountCents, tipCents: appointments.tipCents })
      .from(appointments)
      .where(and(isNull(appointments.deletedAt), eq(appointments.status, "completed"), gte(appointments.startsAt, start), lt(appointments.startsAt, end)));
    const ids = appts.map((a) => a.id);
    const items = ids.length
      ? await tx
          .select({ appointmentId: appointmentItems.appointmentId, priceCents: appointmentItems.priceCents, serviceBps: services.commissionBps })
          .from(appointmentItems)
          .innerJoin(services, eq(services.id, appointmentItems.serviceId))
          .where(inArray(appointmentItems.appointmentId, ids))
      : [];
    const prods = ids.length
      ? await tx
          .select({ appointmentId: appointmentProducts.appointmentId, cents: sql<number>`(${appointmentProducts.unitPriceCents} * ${appointmentProducts.quantity})::int`, bps: appointmentProducts.commissionBps })
          .from(appointmentProducts)
          .where(and(inArray(appointmentProducts.appointmentId, ids), isNull(appointmentProducts.deletedAt)))
      : [];
    const rows = new Map<string, CommissionRow>(pros.map((p) => [p.id, { professionalId: p.id, name: p.name, appointments: 0, servicesCents: 0, productsCents: 0, discountCents: 0, commissionCents: 0, tipsCents: 0, totalCents: 0 }]));
    const proBps = new Map(pros.map((p) => [p.id, p.bps]));
    for (const a of appts) {
      const row = rows.get(a.professionalId);
      if (!row) continue;
      const lines = [
        ...items.filter((i) => i.appointmentId === a.id).map((i) => ({ cents: i.priceCents, bps: i.serviceBps ?? proBps.get(a.professionalId) ?? 0, kind: "s" as const })),
        ...prods.filter((p) => p.appointmentId === a.id).map((p) => ({ cents: Number(p.cents), bps: p.bps, kind: "p" as const })),
      ];
      const gross = lines.reduce((s, l) => s + l.cents, 0);
      const discount = Math.min(a.discountCents, gross);
      let allocated = 0;
      lines.forEach((l, i) => {
        // Rateio do desconto; a última linha leva a sobra do arredondamento.
        const share = i === lines.length - 1 ? discount - allocated : gross ? Math.round((discount * l.cents) / gross) : 0;
        allocated += share;
        row.commissionCents += applyBps(l.cents - share, l.bps);
        if (l.kind === "s") row.servicesCents += l.cents;
        else row.productsCents += l.cents;
      });
      row.appointments += 1;
      row.discountCents += discount;
      row.tipsCents += a.tipCents;
    }
    for (const r of rows.values()) r.totalCents = r.commissionCents + r.tipsCents;
    return [...rows.values()];
  });
}

// ---------------------------------------------------------------------------
// Produtos
// ---------------------------------------------------------------------------

export async function listProducts(tenantId: string, opts: { shopOnly?: boolean } = {}) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(products)
      .where(and(isNull(products.deletedAt), opts.shopOnly ? and(eq(products.active, true), eq(products.showInShop, true)) : undefined))
      .orderBy(asc(products.name)),
  );
}

export async function lowStock(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({ id: products.id, name: products.name, stock: products.stock, minStock: products.minStock })
      .from(products)
      .where(and(isNull(products.deletedAt), eq(products.active, true), sql`${products.stock} <= ${products.minStock}`, ne(products.minStock, 0))),
  );
}
