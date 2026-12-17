"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { platformDb, withTenant } from "@/db/client";
import { coupons, galleryPhotos, promotions, tenants } from "@/db/schema";
import { t } from "@/i18n";
import { parseBRL } from "@/lib/money";
import { audit } from "../audit";
import { requireManagerPanel } from "../context";
import { addPackage, bulkAudience, GrowthError, normalizeCode, redeemLoyalty, sendBulk, setReviewHidden, consumePackageSession, type Audience } from "../growth";
import { ImageError, isEmptyFile, storeImage } from "../media";
import type { ActionResult } from "./agenda";

const uuid = z.uuid();
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function fail(err: unknown): ActionResult {
  if (err instanceof GrowthError) return { ok: false, error: t(`growth.errors.${err.code}`) };
  if (err instanceof ImageError) return { ok: false, error: t("growth.errors.invalid") };
  if (err instanceof z.ZodError) return { ok: false, error: t("growth.errors.invalid") };
  console.error(err);
  return { ok: false, error: t("common.unexpectedError") };
}
const ok = (path = "/app/crescimento"): ActionResult => {
  revalidatePath(path);
  return { ok: true, message: t("growth.saved") };
};

export async function saveLoyaltyAction(d: { goal: number; reward: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const goal = z.number().int().min(0).max(50).parse(d.goal);
    const reward = d.reward.trim().slice(0, 80) || null;
    await platformDb().update(tenants).set({ loyaltyGoal: goal, loyaltyReward: reward }).where(eq(tenants.id, tenant.id));
    await withTenant(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "tenant.loyalty", entity: "tenant", entityId: tenant.id, after: { goal, reward } }));
    return ok();
  } catch (err) {
    return fail(err);
  }
}

export async function redeemLoyaltyAction(customerId: string): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    await redeemLoyalty(tenant, uuid.parse(customerId), { userId: session.user.id });
    return ok(`/app/clientes/${customerId}`);
  } catch (err) {
    return fail(err);
  }
}

export async function addCouponAction(d: { code: string; percent: string; amount: string; validUntil: string; maxUses: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const code = normalizeCode(d.code);
    if (code.length < 3) throw new GrowthError("invalid");
    const percent = d.percent ? z.coerce.number().int().min(1).max(100).parse(d.percent) : null;
    const amountCents = !percent && d.amount ? parseBRL(d.amount) : null;
    if (!percent && !amountCents) throw new GrowthError("invalid");
    const values = { tenantId: tenant.id, code, percent, amountCents, validUntil: d.validUntil ? DATE.parse(d.validUntil) : null, maxUses: d.maxUses ? z.coerce.number().int().min(1).parse(d.maxUses) : null };
    await withTenant(tenant.id, async (tx) => {
      const [row] = await tx.insert(coupons).values(values).returning({ id: coupons.id });
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "coupon.create", entity: "coupon", entityId: row.id, after: values });
    });
    return ok();
  } catch (err) {
    if ((err as { cause?: { code?: string } }).cause?.code === "23505") return { ok: false, error: t("growth.errors.invalid") };
    return fail(err);
  }
}

export async function removeCouponAction(id: string): Promise<ActionResult> {
  const { tenant } = await requireManagerPanel();
  await withTenant(tenant.id, (tx) => tx.update(coupons).set({ deletedAt: new Date(), active: false }).where(eq(coupons.id, uuid.parse(id))));
  return ok();
}

export async function addPromotionAction(d: { weekday: number; from: string; to: string; percent: number }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const toMin = (v: string) => {
      const m = /^(\d{2}):(\d{2})$/.exec(v);
      if (!m) throw new GrowthError("invalid");
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const values = { tenantId: tenant.id, weekday: z.number().int().min(0).max(6).parse(d.weekday), startMinute: toMin(d.from), endMinute: toMin(d.to), percent: z.number().int().min(1).max(90).parse(d.percent) };
    if (values.endMinute <= values.startMinute) throw new GrowthError("invalid");
    await withTenant(tenant.id, async (tx) => {
      const [row] = await tx.insert(promotions).values(values).returning({ id: promotions.id });
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "promotion.create", entity: "promotion", entityId: row.id, after: values });
    });
    revalidatePath(`/${tenant.slug}`);
    return ok();
  } catch (err) {
    return fail(err);
  }
}

export async function removePromotionAction(id: string): Promise<ActionResult> {
  const { tenant } = await requireManagerPanel();
  await withTenant(tenant.id, (tx) => tx.update(promotions).set({ deletedAt: new Date(), active: false }).where(eq(promotions.id, uuid.parse(id))));
  revalidatePath(`/${tenant.slug}`);
  return ok();
}

export async function bulkPreviewAction(audience: Audience, tag: string): Promise<number> {
  const { tenant } = await requireManagerPanel();
  return (await bulkAudience(tenant, z.enum(["all", "missing", "tag"]).parse(audience), tag.trim() || null)).length;
}

export async function sendBulkAction(d: { audience: Audience; tag: string; text: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const r = await sendBulk(tenant, { audience: z.enum(["all", "missing", "tag"]).parse(d.audience), tag: d.tag.trim() || null, text: d.text }, { userId: session.user.id });
    revalidatePath("/app/automacoes");
    return { ok: true, message: t("growth.queued", { n: r.queued }) };
  } catch (err) {
    return fail(err);
  }
}

export async function setReviewHiddenAction(id: string, hidden: boolean): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  await setReviewHidden(tenant, uuid.parse(id), hidden, { userId: session.user.id });
  revalidatePath(`/${tenant.slug}`);
  return ok();
}

export async function addGalleryPhotoAction(form: FormData): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const file = form.get("photo");
    if (isEmptyFile(file) || !(file instanceof File)) throw new GrowthError("invalid");
    const caption = String(form.get("caption") ?? "").trim().slice(0, 120) || null;
    await withTenant(tenant.id, async (tx) => {
      const url = await storeImage(tx, tenant.id, file, "service");
      const [row] = await tx.insert(galleryPhotos).values({ tenantId: tenant.id, url, caption }).returning({ id: galleryPhotos.id });
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "gallery.add", entity: "gallery_photo", entityId: row.id });
    });
    revalidatePath(`/${tenant.slug}`);
    return ok();
  } catch (err) {
    return fail(err);
  }
}

export async function removeGalleryPhotoAction(id: string): Promise<ActionResult> {
  const { tenant } = await requireManagerPanel();
  await withTenant(tenant.id, (tx) => tx.update(galleryPhotos).set({ deletedAt: new Date() }).where(and(eq(galleryPhotos.id, uuid.parse(id)))));
  revalidatePath(`/${tenant.slug}`);
  return ok();
}

export async function addPackageAction(d: { customerId: string; name: string; kind: "package" | "monthly"; sessions: number; price: string; validUntil: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const name = z.string().trim().min(2).max(60).parse(d.name);
    await addPackage(
      tenant,
      { customerId: uuid.parse(d.customerId), name, kind: z.enum(["package", "monthly"]).parse(d.kind), sessionsTotal: d.sessions, priceCents: d.price ? (parseBRL(d.price) ?? -1) : 0, validUntil: d.validUntil ? DATE.parse(d.validUntil) : null },
      { userId: session.user.id },
    );
    return ok(`/app/clientes/${d.customerId}`);
  } catch (err) {
    return fail(err);
  }
}

export async function consumePackageSessionAction(packageId: string, customerId: string): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    await consumePackageSession(tenant, uuid.parse(packageId), { userId: session.user.id });
    return ok(`/app/clientes/${customerId}`);
  } catch (err) {
    return fail(err);
  }
}
