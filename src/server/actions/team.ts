"use server";

import { professionalQuota } from "../plan";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { t } from "@/i18n";
import { requirePanel } from "../context";
import { TeamError, grantAccess, removeProfessional, saveProfessional, type DayHours } from "../team";
import { ImageError } from "../media";
import type { FormState } from "./auth";

const toMin = (v: FormDataEntryValue | null) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

async function requireManager() {
  const ctx = await requirePanel();
  if (ctx.role === "professional") throw new Error("forbidden");
  return ctx;
}

/** Incluir ou excluir profissional é só com a Mozzatech (dono da plataforma, pelo modo suporte). */
async function requirePlatformSupport() {
  const ctx = await requireManager();
  if (!ctx.support) throw new Error("forbidden");
  return ctx;
}

const TEAM_ERRORS = {
  invalid_hours: "team.invalidHours",
  password_required: "team.passwordRequired",
  not_found: "team.notFound",
} as const;

/** Lê a jornada do formulário: para cada dia, "trabalha" + até 2 períodos (a pausa fica entre eles). */
function readHours(form: FormData): DayHours[] {
  return Array.from({ length: 7 }, (_, wd) => {
    if (form.get(`d${wd}_on`) !== "on") return { weekday: wd, intervals: [] };
    const intervals: { start: number; end: number }[] = [];
    for (const k of [1, 2]) {
      const s = toMin(form.get(`d${wd}_s${k}`));
      const e = toMin(form.get(`d${wd}_e${k}`));
      if (s !== null && e !== null) intervals.push({ start: s, end: e });
    }
    return { weekday: wd, intervals };
  });
}

export async function saveProfessionalAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session, support } = await requireManager();
  if (!String(form.get("id") ?? "") && !support) return { error: t("team.addOnlyPlatform") };
  if (!String(form.get("id") ?? "")) {
    const quota = await professionalQuota(tenant);
    if (quota.full) return { error: t("plans.upgradeTeam", { n: quota.max }) };
  }
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { fieldErrors: { name: t("common.required") }, error: t("common.checkFields") };
  const commission = Number(String(form.get("commission") ?? "0").replace(",", "."));
  const id = String(form.get("id") ?? "") || null;
  try {
    await saveProfessional(
      tenant.id,
      {
        id: id ? z.uuid().parse(id) : null,
        name,
        active: form.get("active") === "on",
        commissionBps: Number.isFinite(commission) ? Math.round(Math.min(Math.max(commission, 0), 100) * 100) : 0,
        serviceIds: form.getAll("services").map(String).filter((s) => z.uuid().safeParse(s).success),
        hours: readHours(form),
        photo: form.get("photo") instanceof File ? (form.get("photo") as File) : null,
      },
      session.user.id,
    );
  } catch (err) {
    if (err instanceof TeamError) return { error: t(TEAM_ERRORS[err.code]) };
    if (err instanceof ImageError) return { error: err.reason === "too_big" ? t("adminBiz.photoTooBig") : t("adminBiz.invalidPhoto") };
    throw err;
  }
  revalidatePath("/app", "layout");
  revalidatePath("/[slug]", "page");
  return { ok: t("team.saved") };
}

export async function removeProfessionalAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePlatformSupport();
  await removeProfessional(tenant.id, z.uuid().parse(form.get("id")), session.user.id);
  revalidatePath("/app", "layout");
}

export async function grantAccessAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session } = await requireManager();
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { fieldErrors: { email: t("auth.invalidEmail") }, error: t("common.checkFields") };
  try {
    await grantAccess(tenant.id, z.uuid().parse(form.get("id")), email, String(form.get("password") ?? "") || null, session.user.id);
  } catch (err) {
    if (err instanceof TeamError) return { error: t(TEAM_ERRORS[err.code]) };
    throw err;
  }
  revalidatePath("/app", "layout");
  return { ok: t("team.accessGranted") };
}
