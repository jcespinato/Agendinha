import { NextResponse } from "next/server";
import { z } from "zod";
import { handler, requireApiTenant } from "@/server/api";
import { listAppointments } from "@/server/repo/appointments";

const query = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});

/** GET /api/v1/appointments?from&to: agendamentos do negócio ativo no período. */
export const GET = handler(async (req: Request) => {
  const { tenantId } = await requireApiTenant(req);
  const url = new URL(req.url);
  const now = new Date();
  const q = query.parse({
    from: url.searchParams.get("from") ?? new Date(now.getTime() - 30 * 864e5).toISOString(),
    to: url.searchParams.get("to") ?? new Date(now.getTime() + 60 * 864e5).toISOString(),
  });
  return NextResponse.json({ data: await listAppointments(tenantId, q) });
});
