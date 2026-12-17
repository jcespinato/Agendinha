import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, customers, payments, professionals } from "@/db/schema";
import { dateRange } from "@/lib/slots";
import { localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { grandTotal } from "./finance";
import type { Tenant } from "./tenants";

/** Estatísticas do período com comparação ao período anterior de mesmo tamanho (RF-25, RF-45). */

export type Kpis = {
  appointments: number;
  completed: number;
  cancelled: number;
  noShow: number;
  online: number;
  billedCents: number;
  receivedCents: number;
  avgTicketCents: number;
  newCustomers: number;
  returningCustomers: number;
  noShowRate: number;
  cancelRate: number;
};

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function previousPeriod(from: string, to: string) {
  const len = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
  return { from: shift(from, -len), to: shift(from, -1) };
}

async function kpis(tenant: Tenant, from: string, to: string) {
  const start = zonedDateTimeToUtc(from, 0, tenant.timezone);
  const end = zonedDateTimeToUtc(to, 1440, tenant.timezone);
  return withTenant(tenant.id, async (tx) => {
    const appts = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        status: appointments.status,
        origin: appointments.origin,
        customerId: appointments.customerId,
        professionalId: appointments.professionalId,
        totalCents: appointments.totalCents,
        productsCents: appointments.productsCents,
        discountCents: appointments.discountCents,
        tipCents: appointments.tipCents,
      })
      .from(appointments)
      .where(and(isNull(appointments.deletedAt), gte(appointments.startsAt, start), lt(appointments.startsAt, end)));
    const [{ received }] = await tx
      .select({ received: sql<number>`coalesce(sum(${payments.amountCents}),0)::int` })
      .from(payments)
      .where(and(isNull(payments.deletedAt), gte(payments.paidAt, start), lt(payments.paidAt, end)));
    // Cliente novo = primeiro atendimento (não cancelado) dele caiu no período.
    const firsts = await tx.execute<{ customer_id: string; first: Date }>(sql`
      select customer_id, min(starts_at) as first from appointments
       where deleted_at is null and status <> 'cancelled' group by customer_id`);
    const firstBy = new Map(firsts.rows.map((r) => [r.customer_id, new Date(r.first)]));
    const done = appts.filter((a) => a.status === "completed");
    const billed = done.reduce((s, a) => s + grandTotal(a), 0);
    const seen = new Set(appts.filter((a) => a.status !== "cancelled").map((a) => a.customerId));
    let fresh = 0;
    for (const c of seen) {
      const f = firstBy.get(c);
      if (f && f >= start && f < end) fresh++;
    }
    const valid = appts.filter((a) => a.status !== "cancelled");
    const k: Kpis = {
      appointments: appts.length,
      completed: done.length,
      cancelled: appts.filter((a) => a.status === "cancelled").length,
      noShow: appts.filter((a) => a.status === "no_show").length,
      online: appts.filter((a) => a.origin === "online").length,
      billedCents: billed,
      receivedCents: Number(received),
      avgTicketCents: done.length ? Math.round(billed / done.length) : 0,
      newCustomers: fresh,
      returningCustomers: seen.size - fresh,
      noShowRate: valid.length ? appts.filter((a) => a.status === "no_show").length / valid.length : 0,
      cancelRate: appts.length ? appts.filter((a) => a.status === "cancelled").length / appts.length : 0,
    };
    return { k, appts };
  });
}

export async function statsReport(tenant: Tenant, from: string, to: string) {
  const prev = previousPeriod(from, to);
  const cur = await kpis(tenant, from, to);
  const before = await kpis(tenant, prev.from, prev.to);
  const tz = tenant.timezone;

  // Linha: faturamento (concluídos) por dia.
  const days = dateRange(from, Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1);
  const byDay = new Map(days.map((d) => [d, 0]));
  for (const a of cur.appts) if (a.status === "completed") byDay.set(localDateKey(a.startsAt, tz), (byDay.get(localDateKey(a.startsAt, tz)) ?? 0) + grandTotal(a));

  // Mapa de calor: dia da semana × hora (agendamentos não cancelados).
  const heat: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const a of cur.appts) {
    if (a.status === "cancelled") continue;
    const local = new Date(a.startsAt.toLocaleString("en-US", { timeZone: tz }));
    heat[local.getDay()][local.getHours()]++;
  }

  const extra = await withTenant(tenant.id, async (tx) => {
    const start = zonedDateTimeToUtc(from, 0, tz);
    const end = zonedDateTimeToUtc(to, 1440, tz);
    const topServices = await tx
      .select({ name: appointmentItems.name, count: sql<number>`count(*)::int`, cents: sql<number>`sum(${appointmentItems.priceCents})::int` })
      .from(appointmentItems)
      .innerJoin(appointments, eq(appointments.id, appointmentItems.appointmentId))
      .where(and(isNull(appointments.deletedAt), eq(appointments.status, "completed"), gte(appointments.startsAt, start), lt(appointments.startsAt, end)))
      .groupBy(appointmentItems.name)
      .orderBy(sql`count(*) desc`)
      .limit(8);
    const byPro = await tx
      .select({ name: professionals.name, count: sql<number>`count(*)::int` })
      .from(appointments)
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .where(and(isNull(appointments.deletedAt), eq(appointments.status, "completed"), gte(appointments.startsAt, start), lt(appointments.startsAt, end)))
      .groupBy(professionals.name)
      .orderBy(sql`count(*) desc`);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(customers).where(isNull(customers.deletedAt));
    return { topServices, byPro, totalCustomers: Number(total) };
  });

  return { from, to, prev, current: cur.k, previous: before.k, revenueByDay: [...byDay.entries()].map(([date, cents]) => ({ date, cents })), heat, ...extra };
}

export function statsCsv(r: Awaited<ReturnType<typeof statsReport>>) {
  const lines = ["data;faturamento"];
  for (const d of r.revenueByDay) lines.push(`${d.date};${(d.cents / 100).toFixed(2).replace(".", ",")}`);
  lines.push("", "indicador;periodo;anterior");
  for (const key of Object.keys(r.current) as (keyof Kpis)[]) lines.push(`${key};${r.current[key]};${r.previous[key]}`);
  lines.push("", "servico;quantidade;valor");
  for (const s of r.topServices) lines.push(`"${s.name.replace(/"/g, '""')}";${s.count};${(Number(s.cents) / 100).toFixed(2).replace(".", ",")}`);
  return lines.join("\n");
}
