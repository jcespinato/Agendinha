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

export type PanelContext = { session: SessionUser; tenant: Tenant; role: Role; support?: boolean };

/**
 * Contexto do painel: usuário logado + negócio ativo da sessão, validando o vínculo.
 * Sem negócio ativo válido, manda escolher (ou ativa o único disponível).
 */
export async function requirePanel(): Promise<PanelContext> {
  const session = await requireUser("/app");
  // Senha inicial criada por outra pessoa: troca antes de usar o painel.
  if (session.user.mustChangePassword && !session.supportTenantId) redirect("/app/senha");
  // Modo suporte (RF-34): só o dono da plataforma; entra como dono, e tudo fica no histórico com o id dele.
  if (session.supportTenantId && session.user.isPlatformAdmin) {
    const tenant = await getTenantById(session.supportTenantId);
    if (tenant) return { session, tenant, role: "owner", support: true };
  }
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

/**
 * Quem pode editar o cadastro de um negócio: o dono da plataforma (/admin) ou o dono/gerente
 * do próprio negócio no painel. O tenantId vem do formulário e é conferido contra o vínculo.
 */
export async function requireTenantEditor(tenantId: string): Promise<SessionUser> {
  const session = await requireUser("/app");
  if (session.user.isPlatformAdmin) return session;
  const list = await listUserMemberships(session.user.id);
  const m = list.find((x) => x.tenantId === tenantId);
  if (!m || m.role === "professional") redirect("/app");
  return session;
}

/** Telas de gestão (serviços, equipe, clientes, configurações): profissional sem gestão vai para a agenda. */
export async function requireManagerPanel(): Promise<PanelContext> {
  const ctx = await requirePanel();
  if (ctx.role === "professional") redirect("/app/agenda");
  return ctx;
}
