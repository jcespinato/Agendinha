import { and, eq, gte, inArray, notInArray, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { messages, professionals } from "@/db/schema";
import { PLANS, PLAN_MAX_PROFESSIONALS, PLAN_MONTHLY_MESSAGES, isPlan, planPriceCents, type Plan } from "@/lib/plans";
import { formatMoney } from "@/lib/time";

/** Preço formatado de cada plano, para telas (o cliente não lê process.env). */
export function planPrices(): Record<Plan, string> {
  return Object.fromEntries(PLANS.map((p) => [p, formatMoney(planPriceCents(p))])) as Record<Plan, string>;
}

export const planOf = (tenant: { plan: string }): Plan => (isPlan(tenant.plan) ? tenant.plan : "profissional");

/** Início do mês corrente (UTC-3 é irrelevante para um limite mensal aproximado). */
const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** Mensagens automáticas enviadas (ou na fila) neste mês. */
export async function monthlyMessageCount(tenantId: string, now = new Date()) {
  const [{ n }] = await withTenant(tenantId, (tx) =>
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(inArray(messages.status, ["queued", "sent"]), notInArray(messages.kind, ["test", "reply"]), gte(messages.createdAt, monthStart(now)))),
  );
  return Number(n);
}

export const messageLimit = () => Number(process.env.PLAN_MONTHLY_MESSAGES ?? PLAN_MONTHLY_MESSAGES);

/** Quantos profissionais ativos o negócio já tem e quantos o plano permite. */
export async function professionalQuota(tenant: { id: string; plan: string }) {
  const [{ n }] = await withTenant(tenant.id, (tx) =>
    tx.select({ n: sql<number>`count(*)::int` }).from(professionals).where(eq(professionals.active, true)),
  );
  const max = PLAN_MAX_PROFESSIONALS[planOf(tenant)];
  return { used: Number(n), max, full: Number(n) >= max };
}
