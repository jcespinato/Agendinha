import { handler, requireApiTenant } from "@/server/api";
import { exportCustomersCsv } from "@/server/repo/customers";

/** GET /api/v1/customers/export: planilha CSV dos clientes do negócio ativo. */
export const GET = handler(async (req: Request) => {
  const { tenantId } = await requireApiTenant(req);
  return new Response(await exportCustomersCsv(tenantId), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="clientes.csv"', "cache-control": "no-store" },
  });
});
