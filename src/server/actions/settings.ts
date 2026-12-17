"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { platformDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { t } from "@/i18n";
import { audit } from "../audit";
import { requirePanel } from "../context";
import type { FormState } from "./auth";

const rules = z.object({
  minAdvanceMinutes: z.coerce.number().int().min(0).max(7 * 1440),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365),
  cancelAdvanceMinutes: z.coerce.number().int().min(0).max(7 * 1440),
  slotStepMinutes: z.coerce.number().int().refine((v) => [5, 10, 15, 20, 30, 60].includes(v)),
});

/** Regras de agendamento (§5.5): antecedência, janela, prazo para cancelar, passo, vários serviços, aprovação. */
export async function saveRulesAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session, role } = await requirePanel();
  if (role === "professional") return { error: t("settings.forbidden") };
  const parsed = rules.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: t("common.checkFields") };
  const patch = {
    ...parsed.data,
    allowMultipleServices: form.get("allowMultipleServices") === "on",
    requireManualApproval: form.get("requireManualApproval") === "on",
  };
  await platformDb().update(tenants).set(patch).where(eq(tenants.id, tenant.id));
  await withTenant(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "tenant.rules", entity: "tenant", entityId: tenant.id, after: patch }));
  revalidatePath("/app", "layout");
  return { ok: t("settings.saved") };
}
