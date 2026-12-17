import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { loadSession, tokenFromRequest, type SessionUser } from "./auth/session";
import { listUserMemberships, type Role } from "./tenants";

/** Formato único de erro da API (SDD §9): { error: { code, message, details } }. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function jsonError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details ?? null } },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "validation_error", message: "Dados inválidos.", details: err.issues } },
      { status: 400 },
    );
  }
  console.error(err);
  return NextResponse.json(
    { error: { code: "internal_error", message: "Erro interno.", details: null } },
    { status: 500 },
  );
}

export type ApiContext = { session: SessionUser; tenantId: string; role: Role };

/** Autentica a chamada do painel e devolve o negócio ativo (vínculo validado). */
/** CSRF (RNF-06): escrita com cookie só aceita a origem do próprio site. */
function checkOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  if (new URL(origin).host !== host) throw new ApiError(403, "bad_origin", "Origem não permitida.");
}

export async function requireApiTenant(req: Request): Promise<ApiContext> {
  checkOrigin(req);
  const session = await loadSession(tokenFromRequest(req));
  if (!session) throw new ApiError(401, "unauthenticated", "Faça login.");
  if (!session.activeTenantId) throw new ApiError(403, "no_tenant", "Escolha um negócio.");
  const list = await listUserMemberships(session.user.id);
  const m = list.find((x) => x.tenantId === session.activeTenantId);
  if (!m) throw new ApiError(403, "forbidden", "Sem acesso a este negócio.");
  return { session, tenantId: m.tenantId, role: m.role };
}

/** Envolve um handler, convertendo erros no formato padrão. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      return jsonError(err);
    }
  };
}
