import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import {
  appointmentItems,
  appointments,
  customers,
  professionals,
  professionalServices,
  services,
  timeOff,
  workingHours,
} from "@/db/schema";
import { combineServices, dateRange, dayStatus, freeSlots, restrictIntervals, weekdayOf, type DayStatus, type ProfessionalDay, type ServiceWindow } from "@/lib/slots";
import { localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { audit } from "./audit";
import { bookingDiscount, GrowthError } from "./growth";
import type { Tenant } from "./tenants";

/**
 * Reservas (Fase 1): carrega jornada/ocupação, calcula horários livres, cria, cancela e remarca.
 * Todas as funções recebem o negócio já resolvido e usam withTenant (RLS).
 */

/** Status que liberam o horário na agenda. */
const FREEING_STATUSES = ["cancelled"] as const;

export class BookingError extends Error {
  constructor(
    public readonly code:
      | "invalid_services"
      | "invalid_professional"
      | "slot_unavailable"
      | "customer_blocked"
      | "too_late_to_change"
      | "not_found"
      | "already_cancelled"
      | "invalid_coupon",
    public readonly suggestions: { minute: number; startsAt: string }[] = [],
  ) {
    super(code);
  }
}

type ServiceRow = { id: string; name: string; durationMinutes: number; priceCents: number; bufferMinutes: number; hours: ServiceWindow[] | null };

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Serviços ativos escolhidos, na ordem pedida. */
async function loadServices(tx: Tx, ids: string[]): Promise<ServiceRow[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
      bufferMinutes: services.bufferMinutes,
      hours: services.hours,
    })
    .from(services)
    .where(and(inArray(services.id, ids), eq(services.active, true), isNull(services.deletedAt)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = ids.map((id) => byId.get(id)).filter((x): x is ServiceRow => !!x);
  return out.length === ids.length ? out : [];
}

/** Profissionais ativos que fazem TODOS os serviços (ou todos, se nenhum serviço foi escolhido). */
async function eligibleProfessionals(tx: Tx, serviceIds: string[], onlyId?: string | null) {
  const pros = await tx
    .select({ id: professionals.id, name: professionals.name })
    .from(professionals)
    .where(and(eq(professionals.active, true), isNull(professionals.deletedAt), onlyId ? eq(professionals.id, onlyId) : undefined))
    .orderBy(asc(professionals.sortOrder), asc(professionals.name));
  if (serviceIds.length === 0) return pros;
  const links = await tx
    .select({ professionalId: professionalServices.professionalId, serviceId: professionalServices.serviceId })
    .from(professionalServices)
    .where(inArray(professionalServices.serviceId, serviceIds));
  return pros.filter((p) => serviceIds.every((s) => links.some((l) => l.professionalId === p.id && l.serviceId === s)));
}

/** Jornada + ocupação de cada profissional para uma faixa de datas locais. */
async function loadDays(
  tx: Tx,
  tenant: Tenant,
  proIds: string[],
  dates: string[],
  ignoreAppointmentId?: string,
  windows: (ServiceWindow[] | null | undefined)[] = [],
) {
  if (proIds.length === 0 || dates.length === 0) return new Map<string, ProfessionalDay[]>();
  const tz = tenant.timezone;
  const from = zonedDateTimeToUtc(dates[0], 0, tz);
  const to = zonedDateTimeToUtc(dates[dates.length - 1], 24 * 60, tz);
  // Consultas em sequência: a transação usa uma conexão só.
  const hours = await tx
    .select({
      professionalId: workingHours.professionalId,
      weekday: workingHours.weekday,
      start: workingHours.startMinute,
      end: workingHours.endMinute,
    })
    .from(workingHours)
    .where(and(inArray(workingHours.professionalId, proIds), isNull(workingHours.deletedAt)));
  const appts = await tx
    .select({ professionalId: appointments.professionalId, start: appointments.startsAt, end: appointments.blockEndsAt, id: appointments.id })
    .from(appointments)
    .where(
      and(
        inArray(appointments.professionalId, proIds),
        isNull(appointments.deletedAt),
        notInArray(appointments.status, [...FREEING_STATUSES]),
        lt(appointments.startsAt, to),
        sql`${appointments.blockEndsAt} > ${from}`,
      ),
    );
  const offs = await tx
    .select({ professionalId: timeOff.professionalId, start: timeOff.startsAt, end: timeOff.endsAt })
    .from(timeOff)
    .where(
      and(
        isNull(timeOff.deletedAt),
        or(isNull(timeOff.professionalId), inArray(timeOff.professionalId, proIds)),
        lt(timeOff.startsAt, to),
        sql`${timeOff.endsAt} > ${from}`,
      ),
    );
  const map = new Map<string, ProfessionalDay[]>();
  for (const date of dates) {
    const wd = weekdayOf(date);
    map.set(
      date,
      proIds.map((id) => ({
        id,
        intervals: restrictIntervals(
          hours
            .filter((h) => h.professionalId === id && h.weekday === wd)
            .map((h) => ({ start: h.start, end: h.end }))
            .sort((a, b) => a.start - b.start),
          windows,
          wd,
        ),
        busy: [
          ...appts.filter((a) => a.professionalId === id && a.id !== ignoreAppointmentId),
          ...offs.filter((o) => o.professionalId === null || o.professionalId === id),
        ].map((b) => ({ start: b.start, end: b.end })),
      })),
    );
  }
  return map;
}

function rulesFor(tenant: Tenant, now = new Date()) {
  return {
    stepMinutes: tenant.slotStepMinutes,
    now,
    minAdvanceMinutes: tenant.minAdvanceMinutes,
    maxAdvanceDays: tenant.maxAdvanceDays,
    tz: tenant.timezone,
  };
}

/** O painel pode marcar no passado recente e longe no futuro (mas nunca por cima de outro horário). */
function panelRules(tenant: Tenant, now = new Date()) {
  return { ...rulesFor(tenant, now), minAdvanceMinutes: -100_000, maxAdvanceDays: 3650 };
}

export type AvailabilityQuery = { serviceIds: string[]; professionalId?: string | null; date: string };

/** Horários livres de um dia para os serviços escolhidos. */
export async function getAvailability(
  tenant: Tenant,
  q: AvailabilityQuery,
  opts: { ignoreAppointmentId?: string; now?: Date; panel?: boolean } = {},
) {
  return withTenant(tenant.id, async (tx) => {
    const list = await loadServices(tx, q.serviceIds);
    if (list.length === 0) throw new BookingError("invalid_services");
    const pros = await eligibleProfessionals(tx, q.serviceIds, q.professionalId);
    if (q.professionalId && pros.length === 0) throw new BookingError("invalid_professional");
    const combo = combineServices(list);
    const days = await loadDays(tx, tenant, pros.map((p) => p.id), [q.date], opts.ignoreAppointmentId, list.map((x) => x.hours));
    const rules = opts.panel ? panelRules(tenant, opts.now) : rulesFor(tenant, opts.now);
    const slots = freeSlots(q.date, days.get(q.date) ?? [], { ...rules, ...combo });
    return { slots, combo, services: list, professionals: pros };
  });
}

/** Quais serviços ainda têm horário num dia (RF-37: "Sem horário neste dia"). */
export async function getServicesForDay(tenant: Tenant, date: string, professionalId: string | null = null, now = new Date()) {
  return withTenant(tenant.id, async (tx) => {
    const svc = await tx
      .select({ id: services.id, durationMinutes: services.durationMinutes, bufferMinutes: services.bufferMinutes, hours: services.hours })
      .from(services)
      .where(and(eq(services.active, true), isNull(services.deletedAt)));
    const pros = await eligibleProfessionals(tx, [], professionalId);
    const links = await tx
      .select({ professionalId: professionalServices.professionalId, serviceId: professionalServices.serviceId })
      .from(professionalServices);
    const days = (await loadDays(tx, tenant, pros.map((p) => p.id), [date])).get(date) ?? [];
    const rules = rulesFor(tenant, now);
    return svc.map((s) => {
      const wd = weekdayOf(date);
      const able = days
        .filter((d) => links.some((l) => l.professionalId === d.id && l.serviceId === s.id))
        .map((d) => ({ ...d, intervals: restrictIntervals(d.intervals, [s.hours], wd) }));
      return { id: s.id, available: freeSlots(date, able, { ...rules, durationMinutes: s.durationMinutes, bufferMinutes: s.bufferMinutes }).length > 0 };
    });
  });
}

export type CalendarDay = { date: string; status: DayStatus };

/**
 * Situação de cada dia para o calendário. Sem serviço escolhido: livre para qualquer
 * serviço / só curtos / cheio / sem expediente (RF-36). Com serviços: livre ou sem horário (RF-37).
 */
export async function getCalendar(
  tenant: Tenant,
  q: { from: string; days: number; serviceIds?: string[]; professionalId?: string | null },
  now = new Date(),
): Promise<CalendarDay[]> {
  return withTenant(tenant.id, async (tx) => {
    const serviceIds = q.serviceIds ?? [];
    const dates = dateRange(q.from, Math.min(Math.max(q.days, 1), 62));
    const pros = await eligibleProfessionals(tx, serviceIds, q.professionalId);
    const rules = rulesFor(tenant, now);
    let shortest: { durationMinutes: number; bufferMinutes: number };
    let longest: { durationMinutes: number; bufferMinutes: number };
    let windows: (ServiceWindow[] | null)[] = [];
    if (serviceIds.length) {
      const list = await loadServices(tx, serviceIds);
      if (list.length === 0) throw new BookingError("invalid_services");
      shortest = longest = combineServices(list);
      windows = list.map((x) => x.hours);
    } else {
      const all = await tx
        .select({ d: services.durationMinutes, b: services.bufferMinutes })
        .from(services)
        .where(and(eq(services.active, true), isNull(services.deletedAt)));
      if (all.length === 0) return dates.map((date) => ({ date, status: "closed" as const }));
      const sorted = [...all].sort((a, b) => a.d - b.d);
      shortest = { durationMinutes: sorted[0].d, bufferMinutes: sorted[0].b };
      const l = sorted[sorted.length - 1];
      longest = { durationMinutes: l.d, bufferMinutes: l.b };
    }
    const days = await loadDays(tx, tenant, pros.map((p) => p.id), dates, undefined, windows);
    const today = localDateKey(now, tenant.timezone);
    return dates.map((date) => {
      const ds = days.get(date) ?? [];
      if (date < today) return { date, status: "closed" as const };
      return { date, status: dayStatus(date, ds, rules, shortest, longest) };
    });
  });
}

export type BookingInput = {
  serviceIds: string[];
  professionalId?: string | null;
  date: string;
  minute: number;
  name: string;
  phone: string; // E.164
  consent: boolean;
  notes?: string | null;
  idempotencyKey?: string | null;
  origin?: "online" | "manual" | "muse";
  userId?: string | null;
  /** Cupom digitado pelo cliente (Fase 5). */
  couponCode?: string | null;
  /** Encaixe fora da grade (só painel, RF-17): ignora jornada e regras, mas nunca sobrepõe outro horário. */
  fit?: boolean;
  ip?: string | null;
};

export type BookingResult = {
  appointmentId: string;
  manageToken: string | null;
  startsAt: Date;
  endsAt: Date;
  professionalName: string;
  services: { name: string; priceCents: number; durationMinutes: number }[];
  totalCents: number;
  discountCents: number;
  status: "pending" | "confirmed";
};

const isExclusion = (err: unknown) => {
  const e = err as { code?: string; cause?: { code?: string } };
  return (e.cause?.code ?? e.code) === "23P01";
};

/** Próximos horários livres do mesmo dia para oferecer quando o escolhido acabou de ser ocupado. */
async function suggestions(tenant: Tenant, q: AvailabilityQuery, after: number, now: Date) {
  try {
    const { slots } = await getAvailability(tenant, q, { now });
    return slots
      .filter((s) => s.minute > after)
      .slice(0, 3)
      .concat(slots.filter((s) => s.minute < after).slice(-3))
      .slice(0, 3)
      .map((s) => ({ minute: s.minute, startsAt: s.startsAt.toISOString() }));
  } catch {
    return [];
  }
}

/**
 * Cria a reserva numa transação. A restrição de exclusão do banco garante que dois clientes
 * nunca ficam com o mesmo horário; o motor só confirma que o horário está dentro das regras.
 */
export async function createBooking(tenant: Tenant, input: BookingInput, now = new Date()): Promise<BookingResult> {
  const q = { serviceIds: input.serviceIds, professionalId: input.professionalId, date: input.date };
  // Painel e assistente marcam com as regras do dono (sem antecedência mínima do cliente).
  const manual = input.origin === "manual" || input.origin === "muse";
  try {
    return await withTenant(tenant.id, async (tx) => {
      if (input.idempotencyKey) {
        const [dup] = await tx
          .select({ id: appointments.id })
          .from(appointments)
          .where(eq(appointments.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (dup) return summarize(tx, dup.id, null);
      }

      const list = await loadServices(tx, input.serviceIds);
      if (list.length === 0) throw new BookingError("invalid_services");
      const pros = await eligibleProfessionals(tx, input.serviceIds, input.professionalId);
      if (pros.length === 0) throw new BookingError("invalid_professional");
      const combo = combineServices(list);
      const startsAt = zonedDateTimeToUtc(input.date, input.minute, tenant.timezone);

      // Painel pode marcar fora das regras de antecedência (mas não por cima de outro horário).
      const rules = manual ? panelRules(tenant, now) : rulesFor(tenant, now);
      const days = await loadDays(tx, tenant, pros.map((p) => p.id), [input.date], undefined, list.map((x) => x.hours));
      const free = freeSlots(input.date, days.get(input.date) ?? [], { ...rules, ...combo });
      const fit = manual && input.fit && input.professionalId;
      const slot = fit ? { minute: input.minute, professionalIds: [input.professionalId!] } : free.find((s) => s.minute === input.minute);
      if (!slot) throw new BookingError("slot_unavailable");
      // "Qualquer profissional": o que tem menos atendimentos no dia.
      const load = (id: string) => (days.get(input.date) ?? []).find((d) => d.id === id)?.busy.length ?? 0;
      const proId = [...slot.professionalIds].sort((a, b) => load(a) - load(b))[0];
      const pro = pros.find((p) => p.id === proId)!;

      // Cliente: um por telefone no negócio.
      const [existing] = await tx
        .select({ id: customers.id, blocked: customers.blocked })
        .from(customers)
        .where(and(eq(customers.phone, input.phone), isNull(customers.deletedAt)))
        .limit(1);
      if (existing?.blocked) throw new BookingError("customer_blocked");
      let customerId = existing?.id;
      if (!customerId) {
        const [c] = await tx
          .insert(customers)
          .values({
            tenantId: tenant.id,
            name: input.name.trim(),
            phone: input.phone,
            messagesConsent: input.consent,
            source: input.origin ?? "online",
          })
          .returning({ id: customers.id });
        customerId = c.id;
      } else if (input.consent) {
        await tx.update(customers).set({ messagesConsent: true }).where(eq(customers.id, customerId));
      }

      // Todo agendamento tem link do cliente (vai na confirmação pelo WhatsApp).
      const token = randomBytes(16).toString("base64url");
      const endsAt = new Date(startsAt.getTime() + combo.durationMinutes * 60_000);
      const status = tenant.requireManualApproval && !manual ? "pending" : "confirmed";
      const discount = await bookingDiscount(tx, tenant, { date: input.date, minute: input.minute, weekday: weekdayOf(input.date), priceCents: combo.priceCents, couponCode: input.couponCode }, now).catch((e) => {
        if (e instanceof GrowthError) throw new BookingError("invalid_coupon");
        throw e;
      });
      const [appt] = await tx
        .insert(appointments)
        .values({
          tenantId: tenant.id,
          customerId,
          professionalId: pro.id,
          startsAt,
          endsAt,
          blockEndsAt: new Date(endsAt.getTime() + combo.bufferMinutes * 60_000),
          status,
          origin: input.origin ?? "online",
          totalCents: combo.priceCents,
          discountCents: discount.cents,
          couponCode: discount.code,
          manageTokenHash: token ? hashToken(token) : null,
          idempotencyKey: input.idempotencyKey ?? null,
          notes: input.notes ?? null,
          confirmedAt: status === "confirmed" ? now : null,
          createdByUserId: input.userId ?? null,
        })
        .returning({ id: appointments.id });
      await tx.insert(appointmentItems).values(
        list.map((s, i) => ({
          tenantId: tenant.id,
          appointmentId: appt.id,
          serviceId: s.id,
          name: s.name,
          priceCents: s.priceCents,
          durationMinutes: s.durationMinutes,
          sortOrder: i,
        })),
      );
      await audit(tx, {
        tenantId: tenant.id,
        userId: input.userId,
        origin: input.origin === "muse" ? "muse" : manual ? "panel" : "customer",
        action: "appointment.create",
        entity: "appointment",
        entityId: appt.id,
        after: { startsAt, professionalId: pro.id, services: list.map((s) => s.id) },
        ip: input.ip,
      });
      return summarize(tx, appt.id, token);
    });
  } catch (err) {
    if (isExclusion(err) && input.fit) throw new BookingError("slot_unavailable");
    if (isExclusion(err) || (err instanceof BookingError && err.code === "slot_unavailable")) {
      throw new BookingError("slot_unavailable", await suggestions(tenant, q, input.minute, now));
    }
    throw err;
  }
}

async function summarize(tx: Tx, appointmentId: string, token: string | null): Promise<BookingResult> {
  const [a] = await tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      totalCents: appointments.totalCents,
      discountCents: appointments.discountCents,
      professionalName: professionals.name,
    })
    .from(appointments)
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, appointmentId));
  const items = await tx
    .select({ name: appointmentItems.name, priceCents: appointmentItems.priceCents, durationMinutes: appointmentItems.durationMinutes })
    .from(appointmentItems)
    .where(eq(appointmentItems.appointmentId, appointmentId))
    .orderBy(asc(appointmentItems.sortOrder));
  return {
    appointmentId: a.id,
    manageToken: token,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    professionalName: a.professionalName,
    services: items,
    totalCents: a.totalCents,
    discountCents: a.discountCents,
    status: a.status === "pending" ? "pending" : "confirmed",
  };
}

// ---------------------------------------------------------------------------
// Gerenciar pelo link do cliente (/<slug>/meu-horario/<token>)
// ---------------------------------------------------------------------------

export async function findByToken(tenant: Tenant, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  return withTenant(tenant.id, async (tx) => {
    const [a] = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        totalCents: appointments.totalCents,
        professionalId: appointments.professionalId,
        professionalName: professionals.name,
        customerName: customers.name,
      })
      .from(appointments)
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(eq(appointments.manageTokenHash, hashToken(token)), isNull(appointments.deletedAt)))
      .limit(1);
    if (!a) return null;
    const items = await tx
      .select({ serviceId: appointmentItems.serviceId, name: appointmentItems.name, priceCents: appointmentItems.priceCents, durationMinutes: appointmentItems.durationMinutes })
      .from(appointmentItems)
      .where(eq(appointmentItems.appointmentId, a.id))
      .orderBy(asc(appointmentItems.sortOrder));
    return { ...a, items };
  });
}

export function canChange(tenant: Tenant, startsAt: Date, now = new Date()) {
  return startsAt.getTime() - now.getTime() >= tenant.cancelAdvanceMinutes * 60_000;
}

export async function cancelByToken(tenant: Tenant, token: string, reason: string | null, now = new Date()) {
  const a = await findByToken(tenant, token);
  if (!a) throw new BookingError("not_found");
  if (a.status === "cancelled") throw new BookingError("already_cancelled");
  if (!canChange(tenant, a.startsAt, now)) throw new BookingError("too_late_to_change");
  await withTenant(tenant.id, async (tx) => {
    await tx
      .update(appointments)
      .set({ status: "cancelled", cancelledAt: now, cancelReason: reason })
      .where(eq(appointments.id, a.id));
    await audit(tx, { tenantId: tenant.id, origin: "customer", action: "appointment.cancel", entity: "appointment", entityId: a.id, after: { reason } });
  });
}

/** Remarca mantendo os mesmos serviços; o horário antigo não conta como ocupado na checagem. */
export async function rescheduleAppointment(
  tenant: Tenant,
  appointmentId: string,
  to: { date: string; minute: number; professionalId?: string | null },
  actor: { origin: "customer" | "panel" | "muse"; userId?: string | null },
  now = new Date(),
) {
  try {
    return await withTenant(tenant.id, async (tx) => {
      const [a] = await tx
        .select({ id: appointments.id, status: appointments.status, startsAt: appointments.startsAt, professionalId: appointments.professionalId })
        .from(appointments)
        .where(and(eq(appointments.id, appointmentId), isNull(appointments.deletedAt)));
      if (!a) throw new BookingError("not_found");
      if (a.status === "cancelled") throw new BookingError("already_cancelled");
      const itemRows = await tx
        .select({ serviceId: appointmentItems.serviceId, durationMinutes: appointmentItems.durationMinutes, priceCents: appointmentItems.priceCents })
        .from(appointmentItems)
        .where(eq(appointmentItems.appointmentId, a.id))
        .orderBy(asc(appointmentItems.sortOrder));
      const svc = await tx
        .select({ id: services.id, bufferMinutes: services.bufferMinutes, hours: services.hours })
        .from(services)
        .where(inArray(services.id, itemRows.map((i) => i.serviceId)));
      const combo = combineServices(
        itemRows.map((i) => ({ ...i, bufferMinutes: svc.find((s) => s.id === i.serviceId)?.bufferMinutes ?? 0 })),
      );
      const serviceIds = itemRows.map((i) => i.serviceId);
      const pros = await eligibleProfessionals(tx, serviceIds, to.professionalId ?? (actor.origin === "customer" ? a.professionalId : null));
      if (pros.length === 0) throw new BookingError("invalid_professional");
      const rules = actor.origin === "customer" ? rulesFor(tenant, now) : panelRules(tenant, now);
      const days = await loadDays(tx, tenant, pros.map((p) => p.id), [to.date], a.id, svc.map((x) => x.hours));
      const slot = freeSlots(to.date, days.get(to.date) ?? [], { ...rules, ...combo }).find((s) => s.minute === to.minute);
      if (!slot) throw new BookingError("slot_unavailable");
      const proId = slot.professionalIds.includes(a.professionalId) ? a.professionalId : slot.professionalIds[0];
      const startsAt = zonedDateTimeToUtc(to.date, to.minute, tenant.timezone);
      const endsAt = new Date(startsAt.getTime() + combo.durationMinutes * 60_000);
      await tx
        .update(appointments)
        .set({ startsAt, endsAt, blockEndsAt: new Date(endsAt.getTime() + combo.bufferMinutes * 60_000), professionalId: proId })
        .where(eq(appointments.id, a.id));
      await audit(tx, {
        tenantId: tenant.id,
        userId: actor.userId,
        origin: actor.origin,
        action: "appointment.reschedule",
        entity: "appointment",
        entityId: a.id,
        before: { startsAt: a.startsAt, professionalId: a.professionalId },
        after: { startsAt, professionalId: proId },
      });
      return { startsAt, endsAt, professionalId: proId };
    });
  } catch (err) {
    if (isExclusion(err)) throw new BookingError("slot_unavailable");
    throw err;
  }
}

/** Faixa de instantes de um dia local, para consultas da agenda. */
export function dayBounds(date: string, tz: string) {
  return { from: zonedDateTimeToUtc(date, 0, tz), to: zonedDateTimeToUtc(date, 24 * 60, tz) };
}


/** Cancela pelo painel ou pelo assistente (sem prazo do cliente). */
export async function cancelAppointment(tenant: Tenant, appointmentId: string, reason: string | null, actor: { origin: "panel" | "muse"; userId?: string | null }) {
  await withTenant(tenant.id, async (tx) => {
    const [a] = await tx.select({ status: appointments.status }).from(appointments).where(and(eq(appointments.id, appointmentId), isNull(appointments.deletedAt)));
    if (!a) throw new BookingError("not_found");
    if (a.status === "cancelled") throw new BookingError("already_cancelled");
    await tx.update(appointments).set({ status: "cancelled", cancelledAt: new Date(), cancelReason: reason }).where(eq(appointments.id, appointmentId));
    await audit(tx, { tenantId: tenant.id, userId: actor.userId, origin: actor.origin, action: "appointment.cancel", entity: "appointment", entityId: appointmentId, after: { reason } });
  });
}

/**
 * Cadastro do cliente antes de agendar (primeira tela da página pública): cria o cliente
 * pelo WhatsApp ou atualiza o consentimento. Não altera o nome de quem já existe.
 */
export async function registerCustomer(tenant: Tenant, input: { name: string; phone: string; consent: boolean }) {
  return withTenant(tenant.id, async (tx) => {
    const [existing] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.phone, input.phone), isNull(customers.deletedAt)))
      .limit(1);
    if (existing) {
      if (input.consent) await tx.update(customers).set({ messagesConsent: true }).where(eq(customers.id, existing.id));
      return { created: false };
    }
    await tx.insert(customers).values({ tenantId: tenant.id, name: input.name.trim(), phone: input.phone, messagesConsent: input.consent, source: "online" });
    return { created: true };
  });
}
