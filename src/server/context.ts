import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, loadSession, setActiveTenant, type SessionUser } from "./auth/session";
import { getTenantById, listUserMemberships, type Role, type Tenant } from "./tenants";

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  return loadSession(store.get(SESSION_COOKIE)?.value);
}

export async function requireUser(next = "/app"): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  return session;
}

export async function requireAdmin(): Promise<SessionUser> {
  const session = await requireUser("/admin");
  if (!session.user.isPlatformAdmin) redirect("/app");
  return session;
}

export type PanelContext = { session: SessionUser; tenant: Tenant; role: Role };

/**
 * Contexto do painel: usuário logado + negócio ativo da sessão, validando o vínculo.
 * Sem negócio ativo válido, manda escolher (ou ativa o único disponível).
 */
export async function requirePanel(): Promise<PanelContext> {
  const session = await requireUser("/app");
  const list = await listUserMemberships(session.user.id);
  let membership = list.find((m) => m.tenantId === session.activeTenantId);
  if (!membership) {
    if (list.length === 1) {
      membership = list[0];
      await setActiveTenant(session.sessionId, membership.tenantId);
    } else {
      redirect("/app/escolher");
    }
  }
  const tenant = await getTenantById(membership.tenantId);
  if (!tenant) redirect("/app/escolher");
  return { session, tenant, role: membership.role };
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
}
