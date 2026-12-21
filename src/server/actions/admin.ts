"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { t } from "@/i18n";
import { parseBRL } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import {
  OwnerPasswordRequired,
  addService,
  createBusiness,
  removeService,
  updateBusinessProfile,
  updateService,
  type ServiceInput,
} from "../admin-business";
import { setTenantPlan } from "../billing";
import { PLANS } from "@/lib/plans";
import { requireAdmin, requireTenantEditor } from "../context";
import { ImageError } from "../media";
import { SlugError, setTenantStatus } from "../tenants";
import type { FormState } from "./auth";

const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const opt = (form: FormData, k: string) => str(form, k) || null;
const fileOf = (v: FormDataEntryValue | null | undefined) => (v && typeof v !== "string" && v.size > 0 ? v : null);

const profileSchema = z.object({
  name: z.string().min(2).max(80),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  whatsapp: z.string().min(8),
});

function readProfile(form: FormData, fieldErrors: Record<string, string>) {
  // Sem o campo de cor (painel do empreendedor), a cor atual fica como está.
  const hasColor = form.has("primaryColor");
  const raw = { name: str(form, "name"), primaryColor: str(form, "primaryColor") || "#2f80ff", whatsapp: str(form, "whatsapp") };
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= t("common.required");
  const whatsapp = raw.whatsapp ? normalizePhone(raw.whatsapp) : null;
  if (raw.whatsapp && !whatsapp) fieldErrors.whatsapp = t("auth.invalidPhone");
  return {
    name: raw.name,
    primaryColor: hasColor ? raw.primaryColor : undefined,
    whatsapp,
    about: opt(form, "about"),
    addressLine: opt(form, "addressLine"),
    city: opt(form, "city"),
    state: opt(form, "state")?.toUpperCase().slice(0, 2) ?? null,
    instagram: opt(form, "instagram")?.replace(/^@/, "") ?? null,
  };
}

function readService(form: FormData, fieldErrors: Record<string, string>, prefix = ""): ServiceInput {
  const name = str(form, `${prefix}name`);
  const price = parseBRL(str(form, `${prefix}price`));
  const duration = Number(str(form, `${prefix}duration`));
  if (!name) fieldErrors[`${prefix}name`] = t("common.required");
  if (price === null) fieldErrors[`${prefix}price`] = t("adminBiz.invalidPrice");
  return {
    name,
    category: opt(form, `${prefix}category`),
    description: opt(form, `${prefix}description`),
    durationMinutes: Number.isInteger(duration) && duration >= 5 && duration <= 720 ? duration : 30,
    priceCents: price ?? 0,
    photo: fileOf(form.get(`${prefix}photo`)),
    hours: readServiceHours(form, fieldErrors),
  };
}

/** Lê os campos h_{dia}_on/start/end; "all" (ou nada marcado no modo todo) = segue a jornada. */
function readServiceHours(form: FormData, fieldErrors: Record<string, string>) {
  if (form.get("hoursMode") !== "custom") return null;
  const toMin = (v: string) => {
    const m = /^(\d{2}):(\d{2})$/.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  const out: { weekday: number; start: number; end: number }[] = [];
  for (let wd = 0; wd < 7; wd++) {
    if (form.get(`h_${wd}_on`) !== "on") continue;
    const start = toMin(str(form, `h_${wd}_start`));
    const end = toMin(str(form, `h_${wd}_end`));
    if (!(start >= 0 && end <= 24 * 60 && start < end)) {
      fieldErrors.hours = t("adminBiz.serviceHoursInvalid");
      continue;
    }
    out.push({ weekday: wd, start, end });
  }
  if (out.length === 0 && !fieldErrors.hours) fieldErrors.hours = t("adminBiz.serviceHoursNone");
  return out;
}

/** Lê os profissionais do formulário de criação: nome, dias, horário e almoço opcional. */
function readProfessionals(form: FormData, fieldErrors: Record<string, string>) {
  const toMin = (v: string) => {
    const m = /^(\d{2}):(\d{2})$/.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  const out: { name: string; hours: Array<[number, number, number]>; photo: File | null }[] = [];
  for (const key of form.getAll("pro_keys").map(String)) {
    const name = str(form, `pro_${key}_name`);
    if (!name) continue;
    const start = toMin(str(form, `pro_${key}_start`));
    const end = toMin(str(form, `pro_${key}_end`));
    const ls = str(form, `pro_${key}_lunch_start`) ? toMin(str(form, `pro_${key}_lunch_start`)) : null;
    const le = str(form, `pro_${key}_lunch_end`) ? toMin(str(form, `pro_${key}_lunch_end`)) : null;
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => form.get(`pro_${key}_d${d}`) === "on");
    const lunchOk = ls === null && le === null ? true : ls !== null && le !== null && start < ls && ls < le && le < end;
    if (!(start < end) || !lunchOk) {
      fieldErrors[`pro_${key}`] = t("adminBiz.proHoursInvalid");
      continue;
    }
    if (days.length === 0) {
      fieldErrors[`pro_${key}`] = t("adminBiz.serviceHoursNone");
      continue;
    }
    const ranges: Array<[number, number]> = ls !== null && le !== null ? [[start, ls], [le, end]] : [[start, end]];
    out.push({ name, photo: fileOf(form.get(`pro_${key}_photo`)), hours: days.flatMap((d) => ranges.map(([a, b]) => [d, a, b] as [number, number, number])) });
  }
  return out;
}

function imageMessage(err: unknown): string | null {
  if (err instanceof ImageError) return err.reason === "too_big" ? t("adminBiz.photoTooBig") : t("adminBiz.invalidPhoto");
  return null;
}

/** Cria o empreendimento completo: negócio, dono, logo e serviços com fotos. */
export async function createBusinessAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const fieldErrors: Record<string, string> = {};
  const profile = readProfile(form, fieldErrors);
  const slug = str(form, "slug").toLowerCase();
  const owner = { name: str(form, "ownerName"), email: str(form, "ownerEmail").toLowerCase(), password: str(form, "ownerPassword") || null };
  if (!owner.name) fieldErrors.ownerName = t("common.required");
  if (!z.string().email().safeParse(owner.email).success) fieldErrors.ownerEmail = t("auth.invalidEmail");

  // Serviços: campos repetidos svc_name, svc_price… na ordem das linhas.
  const names = form.getAll("svc_name").map(String);
  const services: ServiceInput[] = [];
  names.forEach((name, i) => {
    if (!name.trim()) return;
    const price = parseBRL(String(form.getAll("svc_price")[i] ?? ""));
    if (price === null) fieldErrors[`svc_price_${i}`] = t("adminBiz.invalidPrice");
    services.push({
      name: name.trim(),
      category: String(form.getAll("svc_category")[i] ?? "").trim() || null,
      description: String(form.getAll("svc_description")[i] ?? "").trim() || null,
      durationMinutes: Number(form.getAll("svc_duration")[i] ?? 30) || 30,
      priceCents: price ?? 0,
      photo: fileOf(form.getAll("svc_photo")[i]),
    });
  });
  if (services.length === 0) fieldErrors.services = t("adminBiz.needOneService");

  // Profissionais: linhas pro_{chave}_*, na ordem de pro_keys.
  const ownerWorks = form.get("ownerWorks") === "on";
  const professionals = readProfessionals(form, fieldErrors);
  if (!ownerWorks && professionals.length === 0) fieldErrors.professionals = t("adminBiz.needOnePro");
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: t("common.checkFields") };

  let tenantId: string;
  try {
    const tenant = await createBusiness(
      { ...profile, slug, owner, logo: fileOf(form.get("logo")), services, ownerWorks, professionals },
      admin.user.id,
    );
    tenantId = tenant.id;
    const plan = z.enum(PLANS).safeParse(form.get("plan"));
    if (plan.success && plan.data !== tenant.plan) await setTenantPlan(tenant.id, plan.data);
  } catch (err) {
    if (err instanceof SlugError) return { fieldErrors: { slug: t(`slugErrors.${err.problem}`) }, error: t("common.checkFields") };
    if (err instanceof OwnerPasswordRequired) return { fieldErrors: { ownerPassword: t("auth.passwordTooShort") }, error: t("common.checkFields") };
    const msg = imageMessage(err);
    if (msg) return { error: msg };
    throw err;
  }
  revalidatePath("/admin");
  redirect(`/admin/negocios/${tenantId}?criado=1`);
}

const uuid = z.string().uuid();

function revalidateBiz(tenantId: string) {
  revalidatePath(`/admin/negocios/${tenantId}`);
  revalidatePath("/app", "layout");
}

export async function updateBusinessAction(_prev: FormState, form: FormData): Promise<FormState> {
  const tenantId = uuid.parse(form.get("tenantId"));
  const admin = await requireTenantEditor(tenantId);
  const fieldErrors: Record<string, string> = {};
  const profile = readProfile(form, fieldErrors);
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: t("common.checkFields") };
  try {
    await updateBusinessProfile(tenantId, profile, fileOf(form.get("logo")), admin.user.id);
  } catch (err) {
    const msg = imageMessage(err);
    if (msg) return { error: msg };
    throw err;
  }
  revalidateBiz(tenantId);
  return { ok: t("adminBiz.saved") };
}

export async function addServiceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const tenantId = uuid.parse(form.get("tenantId"));
  const admin = await requireTenantEditor(tenantId);
  const fieldErrors: Record<string, string> = {};
  const svc = readService(form, fieldErrors);
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: t("common.checkFields") };
  try {
    await addService(tenantId, svc, admin.user.id);
  } catch (err) {
    const msg = imageMessage(err);
    if (msg) return { error: msg };
    throw err;
  }
  revalidateBiz(tenantId);
  return { ok: t("adminBiz.serviceAdded") };
}

export async function updateServiceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const tenantId = uuid.parse(form.get("tenantId"));
  const admin = await requireTenantEditor(tenantId);
  const serviceId = uuid.parse(form.get("serviceId"));
  const fieldErrors: Record<string, string> = {};
  const svc = readService(form, fieldErrors);
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: t("common.checkFields") };
  try {
    await updateService(tenantId, serviceId, { ...svc, active: form.get("active") === "on" }, admin.user.id);
  } catch (err) {
    const msg = imageMessage(err);
    if (msg) return { error: msg };
    throw err;
  }
  revalidateBiz(tenantId);
  return { ok: t("adminBiz.saved") };
}

export async function removeServiceAction(form: FormData): Promise<void> {
  const tenantId = uuid.parse(form.get("tenantId"));
  const admin = await requireTenantEditor(tenantId);
  const serviceId = uuid.parse(form.get("serviceId"));
  await removeService(tenantId, serviceId, admin.user.id);
  revalidateBiz(tenantId);
}

export async function adminSetStatusAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const tenantId = uuid.parse(form.get("tenantId"));
  const status = z.enum(["trial", "active", "past_due", "suspended"]).parse(form.get("status"));
  await setTenantStatus(tenantId, status, admin.user.id);
  revalidatePath("/admin");
}

/** Troca o plano do negócio (D-56): muda o valor das próximas faturas e libera/trava recursos. */
export async function adminSetPlanAction(form: FormData): Promise<void> {
  await requireAdmin();
  const tenantId = uuid.parse(form.get("tenantId"));
  const plan = z.enum(PLANS).parse(form.get("plan"));
  await setTenantPlan(tenantId, plan);
  revalidateBiz(tenantId);
  revalidatePath("/admin");
}
