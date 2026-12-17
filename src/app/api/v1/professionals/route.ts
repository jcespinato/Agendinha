import { NextResponse } from "next/server";
import { handler, requireApiTenant } from "@/server/api";
import { listProfessionals } from "@/server/repo/catalog";

/** GET /api/v1/professionals: equipe do negócio ativo. */
export const GET = handler(async (req: Request) => {
  const { tenantId } = await requireApiTenant(req);
  return NextResponse.json({ data: await listProfessionals(tenantId) });
});
