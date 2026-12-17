import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/api";
import { getCalendar } from "@/server/booking";
import { bookingApiError, dateParam, ids, proParam, publicTenant } from "@/server/public-api";

const query = z.object({ from: dateParam, days: z.coerce.number().int().min(1).max(62).default(35), services: ids, pro: proParam });

/** GET /api/v1/public/{slug}/calendar?from=AAAA-MM-DD&days=35&services=a,b&pro=id|any */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const days = await getCalendar(tenant, { from: q.from, days: q.days, serviceIds: q.services, professionalId: q.pro }).catch(bookingApiError);
  return NextResponse.json({ days });
});
