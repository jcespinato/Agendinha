import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handler } from "@/server/api";
import { handleInbound } from "@/server/messaging";
import { getTenantById } from "@/server/tenants";
import { checkWebhookSecret, setState } from "@/server/whatsapp/connection";
import { parseEvolutionWebhook } from "@/server/whatsapp/evolution";

type Ctx = { params: Promise<{ tenantId: string; secret: string }> };

/**
 * POST /api/v1/webhooks/whatsapp/{tenantId}/{segredo}: eventos do gateway (mensagens recebidas e
 * mudança de conexão). O segredo é por negócio e muda a cada nova conexão.
 */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const { tenantId, secret } = await ctx.params;
  if (!z.uuid().safeParse(tenantId).success || !(await checkWebhookSecret(tenantId, secret))) {
    throw new ApiError(404, "not_found", "Não encontrado.");
  }
  const tenant = await getTenantById(tenantId);
  if (!tenant) throw new ApiError(404, "not_found", "Não encontrado.");
  const evt = parseEvolutionWebhook(await req.json().catch(() => ({})));
  if (evt.type === "state") await setState(tenantId, evt.state);
  if (evt.type === "message") await handleInbound(tenant, evt.fromE164, evt.text, evt.providerMessageId);
  return NextResponse.json({ ok: true });
});
