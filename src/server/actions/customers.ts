"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { t } from "@/i18n";
import { normalizePhone } from "@/lib/phone";
import { requireManagerPanel, requirePanel } from "../context";
import { redirect } from "next/navigation";
import { anonymizeCustomer, exportCustomerData, importCustomers, parseCustomersCsv, setCustomerBlocked, updateCustomer } from "../repo/customers";
import type { FormState } from "./auth";

export async function updateCustomerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session } = await requirePanel();
  const id = z.uuid().parse(form.get("id"));
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { fieldErrors: { name: t("common.required") }, error: t("common.checkFields") };
  const email = String(form.get("email") ?? "").trim() || null;
  if (email && !z.email().safeParse(email).success) return { fieldErrors: { email: t("auth.invalidEmail") }, error: t("common.checkFields") };
  const birth = String(form.get("birthDate") ?? "").trim() || null;
  const tags = String(form.get("tags") ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((x) => x.slice(0, 30));
  await updateCustomer(tenant.id, id, { name, email, notes: String(form.get("notes") ?? "").trim() || null, birthDate: birth && /^\d{4}-\d{2}-\d{2}$/.test(birth) ? birth : null, tags }, session.user.id);
  revalidatePath("/app/clientes", "layout");
  return { ok: t("customers.saved") };
}

export async function toggleBlockedAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePanel();
  await setCustomerBlocked(tenant.id, z.uuid().parse(form.get("id")), form.get("blocked") === "1", session.user.id);
  revalidatePath("/app/clientes", "layout");
}

export async function importCustomersAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant, session } = await requirePanel();
  const file = form.get("file");
  if (!file || typeof file === "string" || file.size === 0) return { error: t("customers.importNoFile") };
  if (file.size > 2 * 1024 * 1024) return { error: t("customers.importTooBig") };
  const rows = parseCustomersCsv(await file.text());
  if (!rows.length) return { error: t("customers.importEmpty") };
  const r = await importCustomers(tenant.id, rows.slice(0, 5000), session.user.id, (p) => normalizePhone(p));
  revalidatePath("/app/clientes", "layout");
  return {
    ok: t("customers.importDone", { criados: r.created, pulados: r.skipped, invalidos: r.invalid.length }),
  };
}

export async function exportCustomerDataAction(id: string): Promise<string | null> {
  const { tenant, session } = await requireManagerPanel();
  const cid = z.uuid().parse(id);
  const data = await exportCustomerData(tenant.id, cid);
  if (!data) return null;
  const { withTenant } = await import("@/db/client");
  const { audit } = await import("../audit");
  await withTenant(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "customer.export", entity: "customer", entityId: cid }));
  return JSON.stringify(data, null, 2);
}

export async function anonymizeCustomerAction(form: FormData): Promise<void> {
  const { tenant, session } = await requireManagerPanel();
  const id = z.uuid().parse(form.get("id"));
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "ANONIMIZAR") redirect(`/app/clientes/${id}?lgpd=confirmar`);
  await anonymizeCustomer(tenant.id, id, session.user.id);
  revalidatePath("/app/clientes", "layout");
  redirect("/app/clientes?anonimizado=1");
}
