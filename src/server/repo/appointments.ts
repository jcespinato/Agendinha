import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, customers, professionals } from "@/db/schema";

export async function listAppointments(tenantId: string, range: { from: Date; to: Date }) {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        origin: appointments.origin,
        paymentStatus: appointments.paymentStatus,
        totalCents: appointments.totalCents,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
        professionalId: professionals.id,
        professionalName: professionals.name,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .where(
        and(
          isNull(appointments.deletedAt),
          gte(appointments.startsAt, range.from),
          lt(appointments.startsAt, range.to),
        ),
      )
      .orderBy(asc(appointments.startsAt));
    const ids = rows.map((r) => r.id);
    const items = ids.length
      ? await tx
          .select({ appointmentId: appointmentItems.appointmentId, name: appointmentItems.name })
          .from(appointmentItems)
          .where(inArray(appointmentItems.appointmentId, ids))
          .orderBy(asc(appointmentItems.sortOrder))
      : [];
    return rows.map((r) => ({
      ...r,
      services: items.filter((i) => i.appointmentId === r.id).map((i) => i.name),
    }));
  });
}
