"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { t } from "@/i18n";
import { requireManagerPanel } from "../context";
import { AUTOMATIONS, AVAILABLE, saveAutomation, type AutomationKind } from "../messaging";
import { disconnect, refreshConnection, startConnection } from "../whatsapp/connection";
import type { FormState } from "./auth";

export async function connectWhatsappAction(): Promise<{ qr: string | null; state: string; error?: string }> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const r = await startConnection(tenant, session.user.id);
    revalidatePath("/app/automacoes");
    return r;
  } catch (err) {
    console.error(err);
    return { qr: null, state: "disconnected", error: t("automations.gatewayError") };
  }
}

export async function refreshWhatsappAction(): Promise<string> {
  const { tenant } = await requireManagerPanel();
  const s = await refreshConnection(tenant);
  revalidatePath("/app/automacoes");
  return s;
}

export async function disconnectWhatsappAction(): Promise<void> {
  const { tenant, session } = await requireManagerPanel();
  await disconnect(tenant, session.user.id);
  revalidatePath("/app/automacoes");
}

export async function saveAutomationAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session, support } = await requireManagerPanel();
  // Quem paga os disparos é a Mozzatech: horários e textos são definidos por ela, pelo modo suporte.
  if (!support) return { error: t("automations.onlyPlatform") };
  const kind = z.enum([...AVAILABLE] as [AutomationKind, ...AutomationKind[]]).parse(form.get("kind"));
  const template = String(form.get("template") ?? "").trim();
  if (template.length < 5 || template.length > 1000) return { error: t("automations.templateSize") };
  const config: Record<string, number> = {};
  for (const key of Object.keys(AUTOMATIONS[kind].config)) {
    const v = Number(form.get(`cfg_${key}`));
    if (Number.isFinite(v) && v >= 0 && v <= 365) config[key] = v;
  }
  await saveAutomation(tenant.id, kind, { enabled: form.get("enabled") === "on", template, config }, session.user.id);
  revalidatePath("/app/automacoes");
  return { ok: t("automations.saved") };
}
