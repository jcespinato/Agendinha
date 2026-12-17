import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handler, requireApiTenant } from "@/server/api";
import { exportCustomerData } from "@/server/repo/customers";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/customers/{id}/export: dados do cliente em JSON, para atender pedido de
 * acesso ou portabilidade (LGPD art. 18). Só dono e gerente.
 */
export const GET = handler(async (req: Request, ctx: Ctx) => {
  const { tenantId, session, role } = await requireApiTenant(req);
  if (role === "professional") throw new ApiError(403, "forbidden", "Só o dono ou o gerente pode exportar dados de clientes.");
  const id = z.string().uuid().safeParse((await ctx.params).id);
  const data = id.success ? await exportCustomerData(tenantId, id.data, session.user.id) : null;
  if (!data) throw new ApiError(404, "not_found", "Cliente não encontrado.");
  return NextResponse.json(data, {
    headers: {
      "content-disposition": `attachment; filename="cliente-${id.data}.json"`,
      "cache-control": "no-store",
    },
  });
});
