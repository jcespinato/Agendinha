"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { platformDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { t } from "@/i18n";
import { audit } from "../audit";
import { requireManagerPanel, requirePanel } from "../context";
import { revokeClientForTenant } from "../mcp/oauth";
import { isBackgroundKey, isFontKey } from "@/lib/fonts";
import { updateAppearance } from "../admin-business";
import { ImageError } from "../media";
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

/** Desconecta um assistente (revoga todos os tokens dele para este negócio). */
export async function revokeAssistantAction(form: FormData) {
  const { tenant, session } = await requireManagerPanel();
  const clientId = String(form.get("clientId") ?? "");
  if (!clientId) return;
  await revokeClientForTenant(tenant.id, clientId);
  await withTenant(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "assistant.revoke", entity: "oauth_client", entityId: null, after: { clientId } }));
  revalidatePath("/app/configuracoes");
}

const fileOf = (v: FormDataEntryValue | null) => (v && typeof v !== "string" && v.size > 0 ? v : null);

/** Aparência da página (cor, fonte, foto e capa), editada pelo dono ou gerente. */
export async function saveAppearanceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session } = await requireManagerPanel();
  const color = String(form.get("primaryColor") ?? "");
  const font = String(form.get("font") ?? "");
  const background = String(form.get("background") ?? "liso");
  if (!/^#[0-9a-fA-F]{6}$/.test(color) || !isFontKey(font) || !isBackgroundKey(background)) return { error: t("common.checkFields") };
  try {
    await updateAppearance(
      tenant.id,
      {
        primaryColor: color.toLowerCase(),
        font,
        logo: fileOf(form.get("logo")),
        cover: fileOf(form.get("cover")),
        removeCover: form.get("removeCover") === "on",
        background,
        backgroundPhoto: fileOf(form.get("backgroundPhoto")),
      },
      session.user.id,
    );
  } catch (err) {
    if (err instanceof ImageError) return { error: err.reason === "too_big" ? t("adminBiz.photoTooBig") : t("adminBiz.invalidPhoto") };
    throw err;
  }
  revalidatePath("/app", "layout");
  revalidatePath(`/${tenant.slug}`);
  return { ok: t("settings.appearanceSaved") };
}
