import { NextResponse } from "next/server";
import { handler, requireApiTenant } from "@/server/api";
import { listCustomers } from "@/server/repo/customers";

/** GET /api/v1/customers?q=: clientes do negócio ativo. */
export const GET = handler(async (req: Request) => {
  const { tenantId } = await requireApiTenant(req);
  const q = new URL(req.url).searchParams.get("q") ?? undefined;
  return NextResponse.json({ data: await listCustomers(tenantId, { q }) });
});
