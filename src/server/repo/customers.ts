import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, auditLog, customers } from "@/db/schema";
import { audit } from "../audit";

export type Customer = typeof customers.$inferSelect;

export async function listCustomers(tenantId: string, opts: { q?: string; limit?: number } = {}) {
  const q = opts.q?.trim().replace(/[%_\\]/g, "");
  const digits = q?.replace(/\D/g, "");
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(
        and(
          isNull(customers.deletedAt),
          q ? or(ilike(customers.name, `%${q}%`), digits ? ilike(customers.phone, `%${digits}%`) : undefined) : undefined,
        ),
      )
      .orderBy(asc(customers.name))
      .limit(Math.min(opts.limit ?? 100, 500)),
  );
}

export async function getCustomer(tenantId: string, id: string): Promise<Customer | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
      .limit(1),
  );
  return row ?? null;
}

export async function updateCustomer(
  tenantId: string,
  id: string,
  patch: Partial<Pick<Customer, "name" | "email" | "notes" | "birthDate" | "tags">>,
  actorUserId: string,
): Promise<Customer | null> {
  return withTenant(tenantId, async (tx) => {
    const [before] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!before) return null;
    const [after] = await tx.update(customers).set(patch).where(eq(customers.id, id)).returning();
    await audit(tx, {
      tenantId,
      userId: actorUserId,
      action: "customer.update",
      entity: "customer",
      entityId: id,
      before: patch && Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Customer]])),
      after: patch,
    });
    return after;
  });
}

/**
 * LGPD art. 18, II e V (acesso e portabilidade): tudo o que o negócio guarda sobre um cliente,
 * em formato estruturado. Tokens internos (gerenciamento, idempotência) ficam de fora.
 */
export async function exportCustomerData(tenantId: string, id: string, actorUserId: string) {
  return withTenant(tenantId, async (tx) => {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
      .limit(1);
    if (!customer) return null;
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
        confirmedAt: appointments.confirmedAt,
        cancelledAt: appointments.cancelledAt,
        cancelReason: appointments.cancelReason,
        createdAt: appointments.createdAt,
      })
      .from(appointments)
      .where(and(eq(appointments.customerId, id), isNull(appointments.deletedAt)))
      .orderBy(asc(appointments.startsAt));
    const items = appts.length
      ? await tx
          .select({
            appointmentId: appointmentItems.appointmentId,
            name: appointmentItems.name,
            priceCents: appointmentItems.priceCents,
            durationMinutes: appointmentItems.durationMinutes,
          })
          .from(appointmentItems)
          .where(
            inArray(
              appointmentItems.appointmentId,
              appts.map((a) => a.id),
            ),
          )
          .orderBy(asc(appointmentItems.sortOrder))
      : [];
    await audit(tx, { tenantId, userId: actorUserId, action: "customer.export", entity: "customer", entityId: id });
    return {
      exportadoEm: new Date().toISOString(),
      cliente: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        birthDate: customer.birthDate,
        notes: customer.notes,
        tags: customer.tags,
        messagesConsent: customer.messagesConsent,
        optedOutAt: customer.optedOutAt,
        blocked: customer.blocked,
        source: customer.source,
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
      },
      agendamentos: appts.map((a) => ({
        ...a,
        servicos: items
          .filter((i) => i.appointmentId === a.id)
          .map((i) => ({ name: i.name, priceCents: i.priceCents, durationMinutes: i.durationMinutes })),
      })),
    };
  });
}

export const ANON_PHONE = "+999000000000";

/**
 * LGPD art. 18, IV e VI (anonimização/eliminação): apaga os dados que identificam o cliente,
 * mas mantém os agendamentos (sem observações) para as estatísticas e o financeiro do negócio.
 * Também limpa os valores pessoais guardados no log de auditoria desse cliente. Irreversível.
 */
export async function anonymizeCustomer(tenantId: string, id: string, actorUserId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
      .limit(1);
    if (!row) return false;
    await tx
      .update(customers)
      .set({
        name: "Cliente anonimizado",
        // Número fictício (DDI 999 não existe). O índice único de telefone ignora excluídos.
        phone: ANON_PHONE,
        email: null,
        birthDate: null,
        notes: null,
        tags: [],
        messagesConsent: false,
        blocked: false,
        deletedAt: new Date(),
      })
      .where(eq(customers.id, id));
    await tx
      .update(appointments)
      .set({ notes: null, cancelReason: null, manageTokenHash: null })
      .where(eq(appointments.customerId, id));
    await tx
      .update(auditLog)
      .set({ before: null, after: null })
      .where(and(eq(auditLog.entity, "customer"), eq(auditLog.entityId, id)));
    await audit(tx, { tenantId, userId: actorUserId, action: "customer.anonymize", entity: "customer", entityId: id });
    return true;
  });
}
