"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { platformDb } from "@/db/client";
import { users } from "@/db/schema";
import { t } from "@/i18n";
import { normalizePhone } from "@/lib/phone";
import { signupOpen } from "@/lib/site";
import { SLUG_RE } from "@/lib/slug";
import { hashPassword, verifyPassword } from "../auth/password";
import { clearRateLimit, hitRateLimit } from "../auth/rate-limit";
import { SESSION_COOKIE, createSession, deleteOtherSessions, deleteSession, loadSession } from "../auth/session";
import { clientIp } from "../context";
import { SlugError, createTenant, listUserMemberships } from "../tenants";

export type FormState = {
  error?: string;
  ok?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

async function startSession(userId: string, activeTenantId: string | null) {
  const store = await cookies();
  const ip = await clientIp();
  const { token, expiresAt } = await createSession(userId, { ip, activeTenantId });
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

function safeNext(next: FormDataEntryValue | null): string {
  const v = typeof next === "string" ? next : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/app";
}

// Hash fixo para gastar o mesmo tempo quando o e-mail não existe (evita enumeração).
const DUMMY_HASH = "$argon2id$v=19$m=19456,t=2,p=1$bZ2B+vpQJ/mTNO0BSzbKgg$mXOootQUiZQp6fe74/znr3XAAcNpO6YuZc0sHp2bHJ4";

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const ip = (await clientIp()) ?? "local";
  const values = { email };

  if ((await hitRateLimit(`login:ip:${ip}`, 30, 15 * 60_000)) || (await hitRateLimit(`login:email:${email}`, 8, 15 * 60_000))) {
    return { error: t("auth.tooManyAttempts"), values };
  }

  const [user] = await platformDb().select().from(users).where(eq(users.email, email)).limit(1);
  const ok = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, password);
  if (!user || !ok || user.deletedAt) return { error: t("auth.invalidCredentials"), values };

  await clearRateLimit(`login:email:${email}`);
  const list = await listUserMemberships(user.id);
  await startSession(user.id, list.length === 1 ? list[0].tenantId : null);
  if (user.mustChangePassword) redirect("/app/senha");
  const next = safeNext(form.get("next"));
  redirect(user.isPlatformAdmin && next === "/app" && list.length === 0 ? "/admin" : next);
}

const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  businessName: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().regex(SLUG_RE),
  phone: z.string().trim().min(8),
  terms: z.literal("on"),
});

export async function signupAction(_prev: FormState, form: FormData): Promise<FormState> {
  if (!signupOpen()) return { error: t("signupClosed.text") };
  const raw = Object.fromEntries(["name", "email", "password", "businessName", "slug", "phone", "terms"].map((k) => [k, String(form.get(k) ?? "")]));
  const values = { ...raw, password: "" };
  const ip = (await clientIp()) ?? "local";
  if (await hitRateLimit(`signup:ip:${ip}`, 10, 60 * 60_000)) return { error: t("auth.tooManyAttempts"), values };

  const parsed = signupSchema.safeParse(raw);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??=
        key === "password"
          ? t("auth.passwordTooShort")
          : key === "email"
            ? t("auth.invalidEmail")
            : key === "slug"
              ? t("slugErrors.invalid_chars")
              : t("common.required");
    }
    return { fieldErrors, values };
  }
  const data = parsed.data;
  const phone = normalizePhone(data.phone);
  if (!phone) return { fieldErrors: { phone: t("auth.invalidPhone") }, values };

  const db = platformDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email)).limit(1);
  if (existing) return { error: t("auth.emailInUse"), values };

  const [user] = await db
    .insert(users)
    .values({ name: data.name, email: data.email, phone, passwordHash: await hashPassword(data.password) })
    .returning();
  try {
    const tenant = await createTenant({ name: data.businessName, slug: data.slug, ownerUserId: user.id, phone });
    await startSession(user.id, tenant.id);
  } catch (err) {
    await db.delete(users).where(eq(users.id, user.id));
    if (err instanceof SlugError) return { fieldErrors: { slug: t(`slugErrors.${err.problem}`) }, values };
    throw err;
  }
  redirect("/app");
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(token);
  store.delete(SESSION_COOKIE);
  redirect("/login");
}

const newPasswordSchema = z.string().min(8).max(200);

/** Troca da própria senha (obrigatória no primeiro acesso com senha inicial, ou quando a pessoa quiser). */
export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const session = await loadSession(token);
  if (!session) redirect("/login");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const fieldErrors: Record<string, string> = {};

  if (await hitRateLimit(`pwchange:${session.user.id}`, 10, 15 * 60_000)) return { error: t("auth.tooManyAttempts") };
  const [user] = await platformDb().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!user || !(await verifyPassword(user.passwordHash, current))) fieldErrors.current = t("password.wrongCurrent");
  if (!newPasswordSchema.safeParse(next).success) fieldErrors.password = t("auth.passwordTooShort");
  else if (next === current) fieldErrors.password = t("password.sameAsOld");
  if (next !== confirm) fieldErrors.confirm = t("password.mismatch");
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: t("common.checkFields") };

  await platformDb().update(users).set({ passwordHash: await hashPassword(next), mustChangePassword: false }).where(eq(users.id, session.user.id));
  // Encerra as outras sessões abertas com a senha antiga; esta continua.
  await deleteOtherSessions(session.user.id, session.sessionId);
  redirect("/app?senha=ok");
}
