"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { platformDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { audit } from "../audit";
import { setSupportTenant } from "../auth/session";
import { invoiceNow, markInvoicePaid, runBillingCycle } from "../billing";
import { requireAdmin, requireUser } from "../context";
import { getTenantById, listUserMemberships, setTenantStatus } from "../tenants";

const uuid = z.uuid();

/** Empreendedor: gera a fatura do período para pagar já. */
export async function payNowAction(form: FormData) {
  const session = await requireUser("/app/mensalidade");
  const tenantId = uuid.parse(form.get("tenantId"));
  const m = (await listUserMemberships(session.user.id)).find((x) => x.tenantId === tenantId);
  if (!m || m.role !== "owner") redirect("/app/mensalidade");
  const tenant = await getTenantById(tenantId);
  if (tenant) await invoiceNow(tenant);
  revalidatePath("/app/mensalidade");
}

export async function markInvoicePaidAction(form: FormData) {
  const admin = await requireAdmin();
  const inv = await markInvoicePaid(uuid.parse(form.get("invoiceId")), admin.user.id);
  if (inv) await withTenant(inv.tenantId, (tx) => audit(tx, { tenantId: inv.tenantId, userId: admin.user.id, origin: "admin", action: "invoice.paid", entity: "invoice", entityId: inv.id, after: { amountCents: inv.amountCents } }));
  revalidatePath("/admin", "layout");
}

export async function runCycleAction() {
  await requireAdmin();
  const r = await runBillingCycle();
  revalidatePath("/admin", "layout");
  redirect(`/admin?ciclo=${r.invoices}-${r.pastDue}-${r.suspended}`);
}

/** Modo suporte (RF-34): registra no histórico do negócio quem entrou e quando. */
export async function startSupportAction(form: FormData) {
  const admin = await requireAdmin();
  const tenantId = uuid.parse(form.get("tenantId"));
  await setSupportTenant(admin.sessionId, tenantId);
  await withTenant(tenantId, (tx) => audit(tx, { tenantId, userId: admin.user.id, origin: "admin", action: "support.start", entity: "tenant", entityId: tenantId }));
  redirect("/app");
}

export async function stopSupportAction() {
  const session = await requireUser("/admin");
  if (session.supportTenantId) {
    const tenantId = session.supportTenantId;
    await withTenant(tenantId, (tx) => audit(tx, { tenantId, userId: session.user.id, origin: "admin", action: "support.stop", entity: "tenant", entityId: tenantId }));
  }
  await setSupportTenant(session.sessionId, null);
  redirect("/admin");
}

export async function requestDeletionAction(form: FormData) {
  const admin = await requireAdmin();
  const tenantId = uuid.parse(form.get("tenantId"));
  await platformDb().update(tenants).set({ deletionRequestedAt: new Date() }).where(eq(tenants.id, tenantId));
  await setTenantStatus(tenantId, "suspended", admin.user.id);
  revalidatePath("/admin", "layout");
}

export async function cancelDeletionAction(form: FormData) {
  const admin = await requireAdmin();
  const tenantId = uuid.parse(form.get("tenantId"));
  await platformDb().update(tenants).set({ deletionRequestedAt: null }).where(eq(tenants.id, tenantId));
  await setTenantStatus(tenantId, "active", admin.user.id);
  revalidatePath("/admin", "layout");
}
