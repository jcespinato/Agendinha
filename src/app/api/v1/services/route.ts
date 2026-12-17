import { NextResponse } from "next/server";
import { handler, requireApiTenant } from "@/server/api";
import { listServices } from "@/server/repo/catalog";

/** GET /api/v1/services: serviços do negócio ativo (inclui pausados). */
export const GET = handler(async (req: Request) => {
  const { tenantId } = await requireApiTenant(req);
  return NextResponse.json({ data: await listServices(tenantId) });
});
