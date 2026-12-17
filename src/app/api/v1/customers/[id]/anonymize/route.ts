import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handler, requireApiTenant } from "@/server/api";
import { anonymizeCustomer } from "@/server/repo/customers";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({ confirmar: z.literal(true) });

/**
 * POST /api/v1/customers/{id}/anonymize com { "confirmar": true }: apaga os dados pessoais
 * do cliente (pedido de eliminação, LGPD art. 18). Irreversível. Só dono e gerente.
 */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const { tenantId, session, role } = await requireApiTenant(req);
  if (role === "professional") throw new ApiError(403, "forbidden", "Só o dono ou o gerente pode anonimizar clientes.");
  const id = z.string().uuid().safeParse((await ctx.params).id);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, "confirmation_required", 'Envie { "confirmar": true } para anonimizar. A ação não pode ser desfeita.');
  const ok = id.success ? await anonymizeCustomer(tenantId, id.data, session.user.id) : false;
  if (!ok) throw new ApiError(404, "not_found", "Cliente não encontrado.");
  return NextResponse.json({ data: { anonymized: true } });
});
