import type { Tx } from "@/db/client";
import { auditLog } from "@/db/schema";

type AuditInput = {
  tenantId: string;
  userId?: string | null;
  origin?: "panel" | "admin" | "customer" | "muse" | "system";
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
};

/** Grava no log de auditoria (deve ser chamado dentro de withTenant). */
export async function audit(tx: Tx, input: AuditInput): Promise<void> {
  await tx.insert(auditLog).values({
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    origin: input.origin ?? "panel",
    action: input.action,
    entity: input.entity,
    entityId: input.entityId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    ip: input.ip ?? null,
  });
}
