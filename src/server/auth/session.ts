import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, ne } from "drizzle-orm";
import { platformDb } from "@/db/client";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE = "agd_sid";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export type SessionUser = {
  sessionId: string;
  activeTenantId: string | null;
  /** Modo suporte: o dono da plataforma vendo o painel deste negócio. */
  supportTenantId: string | null;
  user: { id: string; name: string; email: string; isPlatformAdmin: boolean; mustChangePassword: boolean };
};

export function sessionTtlMs(): number {
  return Number(process.env.SESSION_TTL_DAYS ?? 30) * 24 * 60 * 60 * 1000;
}

export async function createSession(
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null; activeTenantId?: string | null } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + sessionTtlMs());
  await platformDb()
    .insert(sessions)
    .values({
      id: hashToken(token),
      userId,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      activeTenantId: meta.activeTenantId ?? null,
    });
  await platformDb().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  return { token, expiresAt };
}

export async function loadSession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const id = hashToken(token);
  const rows = await platformDb()
    .select({
      sessionId: sessions.id,
      activeTenantId: sessions.activeTenantId,
      supportTenantId: sessions.supportTenantId,
      userId: users.id,
      name: users.name,
      email: users.email,
      isPlatformAdmin: users.isPlatformAdmin,
      mustChangePassword: users.mustChangePassword,
      deletedAt: users.deletedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || row.deletedAt) return null;
  return {
    sessionId: row.sessionId,
    activeTenantId: row.activeTenantId,
    supportTenantId: row.supportTenantId,
    user: { id: row.userId, name: row.name, email: row.email, isPlatformAdmin: row.isPlatformAdmin, mustChangePassword: row.mustChangePassword },
  };
}

export async function setActiveTenant(sessionId: string, tenantId: string | null): Promise<void> {
  await platformDb().update(sessions).set({ activeTenantId: tenantId }).where(eq(sessions.id, sessionId));
}

export async function deleteSession(token: string): Promise<void> {
  await platformDb().delete(sessions).where(eq(sessions.id, hashToken(token)));
}

/** Lê o cookie de sessão de um Request (rotas da API). */
export function tokenFromRequest(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function setSupportTenant(sessionId: string, tenantId: string | null): Promise<void> {
  await platformDb().update(sessions).set({ supportTenantId: tenantId }).where(eq(sessions.id, sessionId));
}

/** Apaga todas as sessões do usuário menos a atual (ex.: depois de trocar a senha). */
export async function deleteOtherSessions(userId: string, keepSessionId: string): Promise<void> {
  await platformDb().delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)));
}
