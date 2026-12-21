import { NextResponse } from "next/server";
import { hasPro } from "@/lib/plans";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { CORS, preflight } from "@/server/mcp/http";
import { authenticateBearer, baseUrl } from "@/server/mcp/oauth";
import { callTool, toolList } from "@/server/mcp/tools";
import { getTenantById } from "@/server/tenants";

/**
 * Servidor MCP (transporte HTTP "streamable", respostas JSON sem streaming). SDD §5.4.
 * Só aceita token OAuth preso a um negócio ativo.
 */
const PROTOCOL = "2025-06-18";
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const rpcResult = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const rpcError = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function unauthorized() {
  return NextResponse.json(rpcError(null, -32001, "Conecte o assistente à Mozzagenda."), {
    status: 401,
    headers: { ...CORS, "WWW-Authenticate": `Bearer resource_metadata="${baseUrl()}/.well-known/oauth-protected-resource"` },
  });
}

export async function POST(req: Request) {
  const auth = await authenticateBearer(req.headers.get("authorization"));
  if (!auth) return unauthorized();
  const tenant = await getTenantById(auth.tenantId);
  if (!tenant || tenant.status === "suspended") return unauthorized();
  if (!hasPro(tenant.plan)) return NextResponse.json(rpcError(null, -32001, "O assistente faz parte do plano Profissional da Mozzagenda."), { status: 403, headers: CORS });
  if (await hitRateLimit(`mcp:${tenant.id}`, 60, 60_000)) return NextResponse.json(rpcError(null, -32000, "Muitas chamadas. Espere um minuto."), { status: 429, headers: CORS });

  const body = (await req.json().catch(() => null)) as Rpc | Rpc[] | null;
  if (!body) return NextResponse.json(rpcError(null, -32700, "JSON inválido."), { status: 400, headers: CORS });
  const batch = Array.isArray(body) ? body : [body];
  const out = [];
  for (const msg of batch) {
    if (msg.id === undefined) continue; // notificações (ex.: notifications/initialized)
    switch (msg.method) {
      case "initialize":
        out.push(rpcResult(msg.id, { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "mozzagenda", version: "1.0.0" }, instructions: `Assistente da agenda de ${tenant.name}. Para ações que mudam a agenda, mostre a prévia ao dono e só chame de novo com confirmar=true depois do "sim" dele.` }));
        break;
      case "ping":
        out.push(rpcResult(msg.id, {}));
        break;
      case "tools/list":
        out.push(rpcResult(msg.id, { tools: toolList() }));
        break;
      case "tools/call": {
        const p = msg.params ?? {};
        out.push(rpcResult(msg.id, await callTool(String(p.name ?? ""), (p.arguments as Record<string, unknown>) ?? {}, { tenant, userId: auth.userId, clientId: auth.clientId })));
        break;
      }
      default:
        out.push(rpcError(msg.id, -32601, `Método não suportado: ${msg.method}`));
    }
  }
  if (!out.length) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(Array.isArray(body) ? out : out[0], { headers: CORS });
}

export function GET() {
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
}
export const OPTIONS = preflight;
