import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { customers } from "@/db/schema";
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
