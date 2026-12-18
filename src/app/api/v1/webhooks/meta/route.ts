import { NextResponse } from "next/server";
import { ApiError, handler } from "@/server/api";
import { handleInbound, routeInboundPhone } from "@/server/messaging";
import { parseMetaInbound, validMetaSignature } from "@/server/whatsapp/cloud";

/**
 * Webhook do WhatsApp oficial (Meta). Configure no app da Meta:
 *   URL de retorno: APP_URL/api/v1/webhooks/meta · Token de verificação: WHATSAPP_CLOUD_VERIFY_TOKEN
 *   Campo assinado: messages
 */

/** GET: a Meta confere o endereço uma vez, devolvendo o desafio se o token bater. */
export const GET = handler(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const token = process.env.WHATSAPP_CLOUD_VERIFY_TOKEN;
  if (!token || q.get("hub.mode") !== "subscribe" || q.get("hub.verify_token") !== token) {
    throw new ApiError(403, "forbidden", "Token de verificação inválido.");
  }
  return new NextResponse(q.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
});

/** POST: mensagens recebidas. Só vale com a assinatura da Meta (WHATSAPP_CLOUD_APP_SECRET). */
export const POST = handler(async (req: Request) => {
  const raw = await req.text();
  if (!validMetaSignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_CLOUD_APP_SECRET ?? "")) {
    throw new ApiError(403, "forbidden", "Assinatura inválida.");
  }
  let payload: unknown = {};
  try {
    payload = JSON.parse(raw);
  } catch {}
  for (const m of parseMetaInbound(payload)) {
    const tenant = await routeInboundPhone(m.fromE164);
    if (tenant) await handleInbound(tenant, m.fromE164, m.text, m.id);
  }
  return NextResponse.json({ ok: true });
});
