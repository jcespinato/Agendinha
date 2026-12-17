import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, customers, professionals, timeOff, workingHours } from "@/db/schema";
import { zonedDateTimeToUtc } from "@/lib/time";
import type { Tenant } from "../tenants";

/** Tudo que a tela de Agenda precisa para um intervalo de datas locais [from, to). */
export async function loadAgenda(tenant: Tenant, from: string, toExclusive: string) {
  const start = zonedDateTimeToUtc(from, 0, tenant.timezone);
  const end = zonedDateTimeToUtc(toExclusive, 0, tenant.timezone);
  return withTenant(tenant.id, async (tx) => {
    const pros = await tx
      .select({ id: professionals.id, name: professionals.name, photoUrl: professionals.photoUrl, userId: professionals.userId })
      .from(professionals)
      .where(and(eq(professionals.active, true), isNull(professionals.deletedAt)))
      .orderBy(asc(professionals.sortOrder), asc(professionals.name));
    const hours = await tx
      .select({ professionalId: workingHours.professionalId, weekday: workingHours.weekday, start: workingHours.startMinute, end: workingHours.endMinute })
      .from(workingHours)
      .where(isNull(workingHours.deletedAt));
    const appts = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        origin: appointments.origin,
        paymentStatus: appointments.paymentStatus,
        totalCents: appointments.totalCents,
        notes: appointments.notes,
        professionalId: appointments.professionalId,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(isNull(appointments.deletedAt), gte(appointments.startsAt, start), lt(appointments.startsAt, end)))
      .orderBy(asc(appointments.startsAt));
    const items = appts.length
      ? await tx
          .select({ appointmentId: appointmentItems.appointmentId, name: appointmentItems.name, serviceId: appointmentItems.serviceId })
          .from(appointmentItems)
          .where(inArray(appointmentItems.appointmentId, appts.map((a) => a.id)))
          .orderBy(asc(appointmentItems.sortOrder))
      : [];
    const blocks = await tx
      .select({ id: timeOff.id, professionalId: timeOff.professionalId, startsAt: timeOff.startsAt, endsAt: timeOff.endsAt, reason: timeOff.reason, kind: timeOff.kind })
      .from(timeOff)
      .where(and(isNull(timeOff.deletedAt), lt(timeOff.startsAt, end), sql`${timeOff.endsAt} > ${start}`))
      .orderBy(asc(timeOff.startsAt));
    return {
      professionals: pros,
      hours,
      appointments: appts.map((a) => ({
        ...a,
        services: items.filter((i) => i.appointmentId === a.id).map((i) => i.name),
        serviceIds: items.filter((i) => i.appointmentId === a.id).map((i) => i.serviceId),
      })),
      blocks,
    };
  });
}

export type AgendaData = Awaited<ReturnType<typeof loadAgenda>>;
