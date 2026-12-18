import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/client";
import { aiCommands, appointments } from "@/db/schema";
import * as mcpRoute from "@/app/api/mcp/route";
import * as registerRoute from "@/app/api/oauth/register/route";
import * as tokenRoute from "@/app/api/oauth/token/route";
import * as revokeRoute from "@/app/api/oauth/revoke/route";
import { issueCode, OAuthError } from "@/server/mcp/oauth";
import { parseDate } from "@/server/mcp/tools";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/** Assistente por MCP: OAuth 2.1 com PKCE, escrita em dois passos, registro e isolamento entre negócios. */
let A: TenantFixture;
let B: TenantFixture;
const REDIRECT = "https://assistente.exemplo/callback";

async function register() {
  const res = await registerRoute.POST(new Request("http://localhost/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Teste", redirect_uris: [REDIRECT] }) }));
  expect(res.status).toBe(201);
  return (await res.json()).client_id as string;
}

async function connect(f: TenantFixture) {
  const clientId = await register();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const params = { clientId, redirectUri: REDIRECT, codeChallenge: challenge, method: "S256", state: "xyz", scope: null };
  const url = new URL(await issueCode(params, f.userId, f.tenantId));
  expect(url.searchParams.get("state")).toBe("xyz");
  const code = url.searchParams.get("code")!;
  const form = (extra: Record<string, string>) => new Request("http://localhost/oauth/token", { method: "POST", body: new URLSearchParams({ client_id: clientId, redirect_uri: REDIRECT, ...extra }).toString() });
  const bad = await tokenRoute.POST(form({ grant_type: "authorization_code", code, code_verifier: "errado".padEnd(43, "x") }));
  expect(bad.status).toBe(400);
  const res = await tokenRoute.POST(form({ grant_type: "authorization_code", code, code_verifier: verifier }));
  expect(res.status).toBe(200);
  const tokens = await res.json();
  // Código é de uso único.
  expect((await tokenRoute.POST(form({ grant_type: "authorization_code", code, code_verifier: verifier }))).status).toBe(400);
  return { clientId, params, ...tokens } as { clientId: string; params: typeof params; access_token: string; refresh_token: string };
}

let seq = 1;
async function rpc(token: string | null, method: string, params?: unknown) {
  const res = await mcpRoute.POST(
    new Request("http://localhost/mcp", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: seq++, method, params }) }),
  );
  return { status: res.status, headers: res.headers, body: res.status === 202 ? null : await res.json() };
}
const tool = async (token: string, name: string, args: Record<string, unknown>) => {
  const r = await rpc(token, "tools/call", { name, arguments: args });
  return { isError: r.body.result.isError as boolean, data: r.body.result.structuredContent as Record<string, unknown> };
};

beforeAll(async () => {
  A = await createTenantFixture("ma");
  B = await createTenantFixture("mb");
});

describe("OAuth + /mcp", () => {
  it("sem token → 401 com o endereço dos metadados", async () => {
    const r = await rpc(null, "tools/list");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("oauth-protected-resource");
    expect((await rpc("inventado", "tools/list")).status).toBe(401);
  });

  it("registro recusa redirect sem https", async () => {
    const res = await registerRoute.POST(new Request("http://localhost/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: ["http://mal.exemplo/cb"] }) }));
    expect(res.status).toBe(400);
  });

  it("profissional não pode autorizar; negócio de outro dono também não", async () => {
    const clientId = await register();
    const p = { clientId, redirectUri: REDIRECT, codeChallenge: "a".repeat(43), method: "S256", state: null, scope: null };
    await expect(issueCode(p, A.userId, B.tenantId)).rejects.toBeInstanceOf(OAuthError);
    await expect(issueCode({ ...p, method: "plain" }, A.userId, A.tenantId)).rejects.toBeInstanceOf(OAuthError);
  });

  it("fluxo completo: initialize, lista, leitura, prévia e confirmação, refresh e revogação", async () => {
    const t = await connect(A);
    const init = await rpc(t.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } });
    expect(init.body.result.serverInfo.name).toBe("mozzagenda");
    const notif = await mcpRoute.POST(new Request("http://localhost/mcp", { method: "POST", headers: { authorization: `Bearer ${t.access_token}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }));
    expect(notif.status).toBe(202);
    const list = await rpc(t.access_token, "tools/list");
    const names = list.body.result.tools.map((x: { name: string }) => x.name);
    expect(names).toEqual(expect.arrayContaining(["ver_agenda", "horarios_livres", "criar_agendamento", "cancelar_agendamento", "remarcar_agendamento", "bloquear_horario", "clientes_sumidos", "buscar_cliente", "listar_servicos", "a_receber", "registrar_pagamento", "resumo_financeiro"]));

    const servicos = await tool(t.access_token, "listar_servicos", {});
    expect(JSON.stringify(servicos.data)).toContain("Corte ma");
    expect(JSON.stringify(servicos.data)).not.toContain("Corte mb");

    // Segunda-feira futura (a agenda de teste só abre às segundas).
    const monday = "2031-06-02";
    const livres = await tool(t.access_token, "horarios_livres", { data: monday, servico: "corte" });
    expect(livres.isError).toBe(false);
    expect((livres.data.horarios as string[])[0]).toBe("09:00");

    const args = { cliente_nome: "Maria Teste", cliente_telefone: "(11) 98888-7777", servico: "Corte ma", data: monday, hora: "10:00" };
    const previa = await tool(t.access_token, "criar_agendamento", args);
    expect(previa.data.previa).toBe(true);
    const before = await withTenant(A.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.origin, "muse")));
    expect(before).toHaveLength(0);

    const feito = await tool(t.access_token, "criar_agendamento", { ...args, confirmar: true });
    expect(feito.isError).toBe(false);
    const id = feito.data.agendamento_id as string;
    const [row] = await withTenant(A.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, id)));
    expect(row.origin).toBe("muse");

    // Horário ocupado → erro com opções.
    const ocupado = await tool(t.access_token, "criar_agendamento", { ...args, cliente_telefone: "11977776666", confirmar: true });
    expect(ocupado.isError).toBe(true);
    expect(Array.isArray(ocupado.data.opcoes)).toBe(true);

    const agenda = await tool(t.access_token, "ver_agenda", { data: "02/06/2031" });
    expect(agenda.data.total).toBe(1);

    const rem = await tool(t.access_token, "remarcar_agendamento", { agendamento_id: id, data: monday, hora: "11:00", confirmar: true });
    expect(rem.isError).toBe(false);
    const canc = await tool(t.access_token, "cancelar_agendamento", { agendamento_id: id });
    expect(canc.data.previa).toBe(true);
    expect((await tool(t.access_token, "cancelar_agendamento", { agendamento_id: id, confirmar: true })).isError).toBe(false);

    const pagar = await tool(t.access_token, "registrar_pagamento", { agendamento_id: A.appointmentId, forma: "pix", valor: "10,00" });
    expect(pagar.data.previa).toBe(true);
    expect((await tool(t.access_token, "registrar_pagamento", { agendamento_id: A.appointmentId, forma: "pix", valor: "10,00", confirmar: true })).isError).toBe(false);
    expect((await tool(t.access_token, "resumo_financeiro", {})).isError).toBe(false);
    expect((await tool(t.access_token, "a_receber", {})).isError).toBe(false);

    const logs = await withTenant(A.tenantId, (tx) => tx.select().from(aiCommands).where(and(eq(aiCommands.tool, "criar_agendamento"))));
    expect(logs.length).toBeGreaterThanOrEqual(3);
    expect(logs.some((l) => l.confirmed && l.ok)).toBe(true);

    // Refresh gira o token; o antigo deixa de valer.
    const refresh = await tokenRoute.POST(new Request("http://localhost/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.clientId }).toString() }));
    expect(refresh.status).toBe(200);
    const again = await tokenRoute.POST(new Request("http://localhost/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.clientId }).toString() }));
    expect(again.status).toBe(400);

    await revokeRoute.POST(new Request("http://localhost/oauth/revoke", { method: "POST", body: new URLSearchParams({ token: t.access_token }).toString() }));
    expect((await rpc(t.access_token, "tools/list")).status).toBe(401);
  });

  it("token de A nunca enxerga nem altera B", async () => {
    const t = await connect(A);
    const agendaB = await tool(t.access_token, "cancelar_agendamento", { agendamento_id: B.appointmentId, confirmar: true });
    expect(agendaB.isError).toBe(true);
    const [b] = await withTenant(B.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, B.appointmentId)));
    expect(b.status).not.toBe("cancelled");
    const busca = await tool(t.access_token, "buscar_cliente", { busca: "Cliente" });
    expect(JSON.stringify(busca.data)).toContain("Cliente ma");
    expect(JSON.stringify(busca.data)).not.toContain("Cliente mb");
    const svc = await tool(t.access_token, "horarios_livres", { data: "2031-06-02", servico: "Corte mb" });
    expect(svc.isError).toBe(true);
  });
});

describe("datas do assistente", () => {
  it("entende hoje, amanhã e DD/MM", () => {
    const now = new Date("2026-12-31T15:00:00Z");
    expect(parseDate("hoje", "America/Sao_Paulo", now)).toBe("2026-12-31");
    expect(parseDate("amanhã", "America/Sao_Paulo", now)).toBe("2027-01-01");
    expect(parseDate("05/01", "America/Sao_Paulo", now)).toBe("2027-01-05");
    expect(parseDate("2027-02-03", "America/Sao_Paulo", now)).toBe("2027-02-03");
  });
});
