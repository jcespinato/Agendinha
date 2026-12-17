"use server";

import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { runAfter } from "../after";
import { onAppointmentEvent } from "../messaging";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, customers, timeOff } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { zonedDateTimeToUtc } from "@/lib/time";
import { audit } from "../audit";
import { BookingError, createBooking, getAvailability, rescheduleAppointment } from "../booking";
import { requirePanel } from "../context";
import { bookingMessage } from "../public-api";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const uuid = z.uuid();
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const STATUSES = ["pending", "confirmed", "in_service", "completed", "cancelled", "no_show"] as const;

function fail(err: unknown): ActionResult {
  if (err instanceof BookingError) return { ok: false, error: bookingMessage(err.code) };
  if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Dados inválidos." };
  console.error(err);
  return { ok: false, error: "Não foi possível salvar. Tente de novo." };
}

/** Muda a situação de um agendamento (confirmar, em atendimento, concluído, faltou, cancelar). */
export async function setAppointmentStatusAction(id: string, status: (typeof STATUSES)[number], reason?: string): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    uuid.parse(id);
    z.enum(STATUSES).parse(status);
    await withTenant(tenant.id, async (tx) => {
      const [before] = await tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, id));
      if (!before) throw new BookingError("not_found");
      const now = new Date();
      await tx
        .update(appointments)
        .set({
          status,
          confirmedAt: status === "confirmed" ? now : undefined,
          cancelledAt: status === "cancelled" ? now : null,
          cancelReason: status === "cancelled" ? (reason ?? null) : null,
        })
        .where(eq(appointments.id, id));
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "appointment.status", entity: "appointment", entityId: id, before, after: { status } });
    });
    if (status === "cancelled" || status === "no_show") runAfter(() => onAppointmentEvent(tenant, id, status === "cancelled" ? "cancelled" : "no_show", { byOwner: true }));
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (err) {
    // Reativar um cancelado por cima de outro horário bate na restrição do banco.
    const e = err as { code?: string; cause?: { code?: string } };
    if ((e.cause?.code ?? e.code) === "23P01") return { ok: false, error: bookingMessage("slot_unavailable") };
    return fail(err);
  }
}

export async function rescheduleAppointmentAction(id: string, date: string, minute: number, professionalId: string | null): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    uuid.parse(id);
    DATE.parse(date);
    await rescheduleAppointment(tenant, id, { date, minute, professionalId }, { origin: "panel", userId: session.user.id });
    runAfter(() => onAppointmentEvent(tenant, id, "rescheduled", { byOwner: true }));
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Horários livres para marcar pelo painel (regras de antecedência relaxadas). */
export async function panelSlotsAction(serviceIds: string[], professionalId: string | null, date: string, ignoreAppointmentId?: string) {
  const { tenant } = await requirePanel();
  try {
    const r = await getAvailability(tenant, { serviceIds, professionalId, date }, { panel: true, ignoreAppointmentId });
    return r.slots.map((s) => ({ minute: s.minute, professionalIds: s.professionalIds }));
  } catch {
    return [];
  }
}

const manualSchema = z.object({
  customerId: z.uuid().nullable(),
  name: z.string().trim().max(80),
  phone: z.string().trim().max(30),
  serviceIds: z.array(z.uuid()).min(1, "Escolha pelo menos um serviço."),
  professionalId: z.uuid().nullable(),
  date: DATE,
  minute: z.number().int().min(0).max(1440),
  notes: z.string().trim().max(500).nullable(),
  fit: z.boolean().optional(),
});

/** Agendamento manual (telefone, balcão). Cliente existente ou novo por nome + WhatsApp. */
export async function createManualAppointmentAction(input: z.input<typeof manualSchema>): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    const d = manualSchema.parse(input);
    let name = d.name;
    let phone: string | null = null;
    if (d.customerId) {
      const [c] = await withTenant(tenant.id, (tx) =>
        tx.select({ name: customers.name, phone: customers.phone }).from(customers).where(and(eq(customers.id, d.customerId!), isNull(customers.deletedAt))),
      );
      if (!c) return { ok: false, error: "Cliente não encontrado." };
      name = c.name;
      phone = c.phone;
    } else {
      if (name.length < 2) return { ok: false, error: "Informe o nome do cliente." };
      phone = normalizePhone(d.phone);
      if (!phone) return { ok: false, error: "WhatsApp do cliente inválido." };
    }
    const created = await createBooking(tenant, {
      serviceIds: d.serviceIds,
      professionalId: d.professionalId,
      date: d.date,
      minute: d.minute,
      name,
      phone,
      consent: false,
      notes: d.notes,
      origin: "manual",
      userId: session.user.id,
      fit: d.fit,
    });
    runAfter(() => onAppointmentEvent(tenant, created.appointmentId, "created", { byOwner: true, manageUrl: `/${tenant.slug}/meu-horario/${created.manageToken}` }));
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

const blockSchema = z.object({
  professionalId: z.uuid().nullable(),
  date: DATE,
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
  allDay: z.boolean(),
  reason: z.string().trim().max(120).nullable(),
});

/** Bloqueia um período (folga, compromisso, feriado). Sem profissional = negócio inteiro. */
export async function blockTimeAction(input: z.input<typeof blockSchema>): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    const d = blockSchema.parse(input);
    const startMinute = d.allDay ? 0 : d.startMinute;
    const endMinute = d.allDay ? 1440 : d.endMinute;
    if (endMinute <= startMinute) return { ok: false, error: "O fim precisa ser depois do início." };
    await withTenant(tenant.id, async (tx) => {
      const [row] = await tx
        .insert(timeOff)
        .values({
          tenantId: tenant.id,
          professionalId: d.professionalId,
          kind: d.allDay ? "day_off" : "block",
          startsAt: zonedDateTimeToUtc(d.date, startMinute, tenant.timezone),
          endsAt: zonedDateTimeToUtc(d.date, endMinute, tenant.timezone),
          reason: d.reason,
        })
        .returning({ id: timeOff.id });
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "time_off.create", entity: "time_off", entityId: row.id, after: d });
    });
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function removeBlockAction(id: string): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    uuid.parse(id);
    await withTenant(tenant.id, async (tx) => {
      await tx.update(timeOff).set({ deletedAt: new Date() }).where(eq(timeOff.id, id));
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "time_off.delete", entity: "time_off", entityId: id });
    });
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Busca rápida de clientes por nome ou telefone para o agendamento manual. */
export async function searchCustomersAction(q: string) {
  const { tenant } = await requirePanel();
  const term = q.trim();
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, "");
  return withTenant(tenant.id, (tx) =>
    tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone })
      .from(customers)
      .where(
        and(
          isNull(customers.deletedAt),
          or(ilike(customers.name, `%${term.replace(/[%_]/g, "")}%`), digits.length >= 4 ? ilike(customers.phone, `%${digits}%`) : undefined),
        ),
      )
      .orderBy(asc(customers.name))
      .limit(8),
  );
}
