"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { platformDb, withTenant } from "@/db/client";
import { customers, products, tenants } from "@/db/schema";
import { t } from "@/i18n";
import { parseBRL } from "@/lib/money";
import { audit } from "../audit";
import { requireManagerPanel, requirePanel } from "../context";
import {
  addExpense,
  addProductToComanda,
  FinanceError,
  PAYMENT_METHODS,
  receiveBalance,
  registerPayment,
  removeExpense,
  removePayment,
  removeProductFromComanda,
  setComandaDetails,
  type PaymentMethod,
} from "../finance";
import { ImageError, isEmptyFile, storeImage } from "../media";
import { chargeNow } from "../messaging";
import type { ActionResult } from "./agenda";

const uuid = z.uuid();
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function fail(err: unknown): ActionResult {
  if (err instanceof FinanceError) return { ok: false, error: t(`finance.errors.${err.code}`) };
  if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? t("common.checkFields") };
  if (err instanceof ImageError) return { ok: false, error: err.reason === "too_big" ? t("adminBiz.photoTooBig") : t("adminBiz.invalidPhoto") };
  console.error(err);
  return { ok: false, error: t("common.unexpectedError") };
}

const done = (): ActionResult => {
  revalidatePath("/app", "layout");
  return { ok: true, message: t("finance.saved") };
};

const money = (v: string, allowZero = true) => {
  const c = v.trim() === "" ? 0 : parseBRL(v);
  if (c === null || (!allowZero && c <= 0)) throw new FinanceError("invalid_amount");
  return c;
};

export async function addProductAction(appointmentId: string, productId: string, quantity: number): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    await addProductToComanda(tenant, uuid.parse(appointmentId), uuid.parse(productId), quantity, { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function removeProductLineAction(lineId: string): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    await removeProductFromComanda(tenant, uuid.parse(lineId), { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function saveComandaAction(appointmentId: string, d: { discount: string; tip: string; payDueDate: string; paymentNote: string; courtesy: boolean }): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    await setComandaDetails(
      tenant,
      uuid.parse(appointmentId),
      { discountCents: money(d.discount), tipCents: money(d.tip), payDueDate: d.payDueDate ? DATE.parse(d.payDueDate) : null, paymentNote: d.paymentNote.trim().slice(0, 300) || null, courtesy: d.courtesy },
      { userId: session.user.id },
    );
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function registerPaymentAction(appointmentId: string, amount: string, method: PaymentMethod, note: string): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    if (!PAYMENT_METHODS.includes(method)) throw new FinanceError("invalid_amount");
    await registerPayment(tenant, uuid.parse(appointmentId), { amountCents: money(amount, false), method, note: note.trim().slice(0, 200) || null }, { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function receiveBalanceAction(appointmentId: string, method: PaymentMethod): Promise<ActionResult> {
  const { tenant, session } = await requirePanel();
  try {
    if (!PAYMENT_METHODS.includes(method)) throw new FinanceError("invalid_amount");
    await receiveBalance(tenant, uuid.parse(appointmentId), method, { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function removePaymentAction(paymentId: string): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    await removePayment(tenant, uuid.parse(paymentId), { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function chargeNowAction(customerId: string): Promise<{ ok: boolean; queued?: boolean; link?: string; error?: string }> {
  const { tenant } = await requireManagerPanel();
  const r = await chargeNow(tenant, uuid.parse(customerId));
  if (!r) return { ok: false, error: t("finance.nothingToReceive") };
  revalidatePath("/app/automacoes");
  return { ok: true, queued: r.queued, link: r.link };
}

export async function addExpenseAction(d: { description: string; category: string; amount: string; spentOn: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const description = z.string().trim().min(2, t("common.required")).max(120).parse(d.description);
    await addExpense(tenant, { description, category: d.category.trim().slice(0, 60) || null, amountCents: money(d.amount, false), spentOn: DATE.parse(d.spentOn) }, { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function removeExpenseAction(id: string): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    await removeExpense(tenant, uuid.parse(id), { userId: session.user.id });
    return done();
  } catch (err) {
    return fail(err);
  }
}

export async function savePixAction(d: { pixKey: string; pixHolder: string }): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  const pixKey = d.pixKey.trim().slice(0, 120) || null;
  const pixHolder = d.pixHolder.trim().slice(0, 80) || null;
  await platformDb().update(tenants).set({ pixKey, pixHolder }).where(eq(tenants.id, tenant.id));
  await withTenant(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "tenant.pix", entity: "tenant", entityId: tenant.id, after: { pixKey, pixHolder } }));
  return done();
}

export async function setChargesOffAction(customerId: string, off: boolean): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const id = uuid.parse(customerId);
    await withTenant(tenant.id, async (tx) => {
      await tx.update(customers).set({ chargesOff: off }).where(eq(customers.id, id));
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "customer.charges_off", entity: "customer", entityId: id, after: { off } });
    });
    return done();
  } catch (err) {
    return fail(err);
  }
}

const productSchema = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(2, t("common.required")).max(80),
  description: z.string().trim().max(300),
  price: z.string(),
  cost: z.string(),
  stock: z.coerce.number().int().min(0).max(100000),
  minStock: z.coerce.number().int().min(0).max(100000),
  commission: z.coerce.number().min(0).max(100),
  showInShop: z.boolean(),
  active: z.boolean(),
});

export async function saveProductAction(input: z.input<typeof productSchema>, files?: FormData): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const d = productSchema.parse(input);
    const values = {
      name: d.name,
      description: d.description || null,
      priceCents: money(d.price, false),
      costCents: money(d.cost),
      stock: d.stock,
      minStock: d.minStock,
      commissionBps: Math.round(d.commission * 100),
      showInShop: d.showInShop,
      active: d.active,
    };
    const photo = files?.get("photo");
    await withTenant(tenant.id, async (tx) => {
      const photoValues: { photoUrl?: string | null } = {};
      if (photo instanceof File && !isEmptyFile(photo)) photoValues.photoUrl = await storeImage(tx, tenant.id, photo, "service");
      else if (files?.get("removePhoto") === "on") photoValues.photoUrl = null;
      Object.assign(values, photoValues);
      let id = d.id;
      if (id) await tx.update(products).set(values).where(eq(products.id, id));
      else [{ id }] = await tx.insert(products).values({ tenantId: tenant.id, ...values }).returning({ id: products.id });
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: d.id ? "product.update" : "product.create", entity: "product", entityId: id, after: values });
    });
    revalidatePath("/app/produtos");
    revalidatePath(`/${tenant.slug}/loja`);
    revalidatePath(`/${tenant.slug}`);
    return { ok: true, message: t("productsPage.saved") };
  } catch (err) {
    return fail(err);
  }
}

export async function removeProductAction(id: string): Promise<ActionResult> {
  const { tenant, session } = await requireManagerPanel();
  try {
    const pid = uuid.parse(id);
    await withTenant(tenant.id, async (tx) => {
      await tx.update(products).set({ deletedAt: new Date() }).where(and(eq(products.id, pid)));
      await audit(tx, { tenantId: tenant.id, userId: session.user.id, action: "product.delete", entity: "product", entityId: pid });
    });
    revalidatePath("/app/produtos");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
