import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { platformDb } from "@/db/client";
import { oauthClients, oauthGrants } from "@/db/schema";
import { listUserMemberships } from "../tenants";

/**
 * Servidor OAuth 2.1 mínimo para o conector MCP (SDD §5.4): registro dinâmico (RFC 7591),
 * código de autorização com PKCE S256 obrigatório, token de acesso de 1h e refresh de 30 dias
 * com rotação. O token fica preso a UM negócio, escolhido na tela de consentimento.
 */

export const ACCESS_TTL_S = 3600;
const REFRESH_TTL_MS = 30 * 864e5;
const CODE_TTL_MS = 10 * 60_000;

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const token = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function baseUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function authServerMetadata() {
  const b = baseUrl();
  return {
    issuer: b,
    authorization_endpoint: `${b}/oauth/autorizar`,
    token_endpoint: `${b}/oauth/token`,
    registration_endpoint: `${b}/oauth/register`,
    revocation_endpoint: `${b}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["agenda"],
  };
}

export function protectedResourceMetadata() {
  const b = baseUrl();
  return { resource: `${b}/mcp`, authorization_servers: [b], scopes_supported: ["agenda"], bearer_methods_supported: ["header"], resource_name: "Mozzagenda" };
}

export class OAuthError extends Error {
  constructor(
    public readonly error: "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "invalid_redirect_uri" | "access_denied",
    public readonly description: string,
  ) {
    super(description);
  }
}

/** Aceita https, ou http só para localhost (clientes de desenvolvimento como o MCP Inspector). */
export function validRedirectUri(uri: string) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    return u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
  } catch {
    return false;
  }
}

export async function registerClient(input: { client_name?: unknown; redirect_uris?: unknown }) {
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) throw new OAuthError("invalid_redirect_uri", "redirect_uris inválidas (use https).");
  const name = String(input.client_name ?? "Assistente").slice(0, 80);
  const id = `agd_${token(18)}`;
  await platformDb().insert(oauthClients).values({ id, name, redirectUris: uris });
  return { client_id: id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
}

export async function getClient(id: string) {
  const [c] = await platformDb().select().from(oauthClients).where(eq(oauthClients.id, id)).limit(1);
  return c ?? null;
}

export type AuthorizeParams = { clientId: string; redirectUri: string; codeChallenge: string; method: string; state: string | null; scope: string | null };

/** Confere os parâmetros antes de mostrar a tela de consentimento. */
export async function checkAuthorize(p: AuthorizeParams) {
  const client = await getClient(p.clientId);
  if (!client) throw new OAuthError("invalid_client", "Aplicativo desconhecido.");
  if (!client.redirectUris.includes(p.redirectUri)) throw new OAuthError("invalid_redirect_uri", "Endereço de retorno não registrado.");
  if (p.method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(p.codeChallenge)) throw new OAuthError("invalid_request", "PKCE S256 é obrigatório.");
  return client;
}

/** Cria o código depois do "Autorizar", conferindo que o usuário gerencia o negócio escolhido. */
export async function issueCode(p: AuthorizeParams, userId: string, tenantId: string) {
  await checkAuthorize(p);
  const m = (await listUserMemberships(userId)).find((x) => x.tenantId === tenantId);
  if (!m || m.role === "professional") throw new OAuthError("access_denied", "Sem acesso de gestão a este negócio.");
  const code = token();
  await platformDb().insert(oauthGrants).values({
    kind: "code",
    tokenHash: sha(code),
    clientId: p.clientId,
    userId,
    tenantId,
    codeChallenge: p.codeChallenge,
    redirectUri: p.redirectUri,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  const url = new URL(p.redirectUri);
  url.searchParams.set("code", code);
  if (p.state) url.searchParams.set("state", p.state);
  return url.toString();
}

async function issueTokens(base: { clientId: string; userId: string; tenantId: string }) {
  const access = token();
  const refresh = token();
  await platformDb().insert(oauthGrants).values([
    { kind: "access", tokenHash: sha(access), ...base, expiresAt: new Date(Date.now() + ACCESS_TTL_S * 1000) },
    { kind: "refresh", tokenHash: sha(refresh), ...base, expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
  ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: "agenda" };
}

async function findGrant(kind: string, value: string) {
  const [g] = await platformDb()
    .select()
    .from(oauthGrants)
    .where(and(eq(oauthGrants.kind, kind), eq(oauthGrants.tokenHash, sha(value)), isNull(oauthGrants.revokedAt), gt(oauthGrants.expiresAt, new Date())))
    .limit(1);
  return g ?? null;
}

export async function exchangeToken(form: URLSearchParams) {
  const grant = form.get("grant_type");
  const clientId = form.get("client_id") ?? "";
  if (grant === "authorization_code") {
    const code = form.get("code") ?? "";
    const verifier = form.get("code_verifier") ?? "";
    const g = await findGrant("code", code);
    if (!g || g.usedAt || g.clientId !== clientId || g.redirectUri !== form.get("redirect_uri")) throw new OAuthError("invalid_grant", "Código inválido ou expirado.");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (challenge !== g.codeChallenge) throw new OAuthError("invalid_grant", "PKCE não confere.");
    // Uso único: marca antes de emitir (corrida perde).
    const used = await platformDb().update(oauthGrants).set({ usedAt: new Date() }).where(and(eq(oauthGrants.id, g.id), isNull(oauthGrants.usedAt))).returning({ id: oauthGrants.id });
    if (!used.length) throw new OAuthError("invalid_grant", "Código já usado.");
    return issueTokens({ clientId, userId: g.userId, tenantId: g.tenantId });
  }
  if (grant === "refresh_token") {
    const g = await findGrant("refresh", form.get("refresh_token") ?? "");
    if (!g || g.clientId !== clientId) throw new OAuthError("invalid_grant", "Refresh token inválido.");
    await platformDb().update(oauthGrants).set({ revokedAt: new Date() }).where(eq(oauthGrants.id, g.id));
    return issueTokens({ clientId, userId: g.userId, tenantId: g.tenantId });
  }
  throw new OAuthError("unsupported_grant_type", "Use authorization_code ou refresh_token.");
}

export async function revokeToken(value: string) {
  await platformDb().update(oauthGrants).set({ revokedAt: new Date() }).where(eq(oauthGrants.tokenHash, sha(value)));
}

/** Token de acesso → negócio e usuário (conferindo que o vínculo ainda existe). */
export async function authenticateBearer(header: string | null) {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  if (!m) return null;
  const g = await findGrant("access", m[1]);
  if (!g) return null;
  const member = (await listUserMemberships(g.userId)).find((x) => x.tenantId === g.tenantId);
  if (!member || member.role === "professional") return null;
  return { tenantId: g.tenantId, userId: g.userId, clientId: g.clientId };
}

/** Painel: conexões ativas do negócio e revogação (Configurações → Assistente). */
export async function listConnections(tenantId: string) {
  const rows = await platformDb()
    .select({ clientId: oauthGrants.clientId, name: oauthClients.name, createdAt: oauthGrants.createdAt })
    .from(oauthGrants)
    .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientId))
    .where(and(eq(oauthGrants.tenantId, tenantId), eq(oauthGrants.kind, "refresh"), isNull(oauthGrants.revokedAt), gt(oauthGrants.expiresAt, new Date())));
  const byClient = new Map<string, { clientId: string; name: string; since: Date }>();
  for (const r of rows) if (!byClient.has(r.clientId) || byClient.get(r.clientId)!.since > r.createdAt) byClient.set(r.clientId, { clientId: r.clientId, name: r.name, since: r.createdAt });
  return [...byClient.values()];
}

export async function revokeClientForTenant(tenantId: string, clientId: string) {
  await platformDb().update(oauthGrants).set({ revokedAt: new Date() }).where(and(eq(oauthGrants.tenantId, tenantId), eq(oauthGrants.clientId, clientId), isNull(oauthGrants.revokedAt)));
}
