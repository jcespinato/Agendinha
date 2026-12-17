"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { platformDb } from "@/db/client";
import { users } from "@/db/schema";
import { t } from "@/i18n";
import { normalizePhone } from "@/lib/phone";
import { hashPassword } from "../auth/password";
import { requireAdmin } from "../context";
import { SlugError, createTenant, setTenantStatus } from "../tenants";
import type { FormState } from "./auth";

const schema = z.object({
  businessName: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase(),
  ownerName: z.string().trim().min(2).max(80),
  ownerEmail: z.string().trim().toLowerCase().email(),
  ownerPassword: z.string().min(8).optional().or(z.literal("")),
  phone: z.string().trim().optional(),
});

/** /admin: cria um negócio e, se preciso, o usuário dono (RF-31). */
export async function adminCreateTenantAction(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const raw = Object.fromEntries(
    ["businessName", "slug", "ownerName", "ownerEmail", "ownerPassword", "phone"].map((k) => [k, String(form.get(k) ?? "")]),
  );
  const values = { ...raw, ownerPassword: "" };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= t("common.required");
    return { fieldErrors, values };
  }
  const d = parsed.data;
  const phone = d.phone ? normalizePhone(d.phone) : null;
  if (d.phone && !phone) return { fieldErrors: { phone: t("auth.invalidPhone") }, values };

  const db = platformDb();
  let [owner] = await db.select().from(users).where(eq(users.email, d.ownerEmail)).limit(1);
  let createdOwner = false;
  if (!owner) {
    if (!d.ownerPassword) return { fieldErrors: { ownerPassword: t("auth.passwordTooShort") }, values };
    [owner] = await db
      .insert(users)
      .values({ name: d.ownerName, email: d.ownerEmail, phone, passwordHash: await hashPassword(d.ownerPassword) })
      .returning();
    createdOwner = true;
  }
  try {
    await createTenant({
      name: d.businessName,
      slug: d.slug,
      ownerUserId: owner.id,
      phone,
      actor: { userId: admin.user.id, origin: "admin" },
    });
  } catch (err) {
    if (createdOwner) await db.delete(users).where(eq(users.id, owner.id));
    if (err instanceof SlugError) return { fieldErrors: { slug: t(`slugErrors.${err.problem}`) }, values };
    throw err;
  }
  revalidatePath("/admin");
  return { ok: t("admin.created"), values: {} };
}

export async function adminSetStatusAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const tenantId = z.string().uuid().parse(form.get("tenantId"));
  const status = z.enum(["trial", "active", "past_due", "suspended"]).parse(form.get("status"));
  await setTenantStatus(tenantId, status, admin.user.id);
  revalidatePath("/admin");
}
