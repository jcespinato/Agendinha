import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/api";
import { getAvailability } from "@/server/booking";
import { bookingApiError, dateParam, ids, proParam, publicTenant } from "@/server/public-api";

const query = z.object({ date: dateParam, services: ids, pro: proParam });

/** GET /api/v1/public/{slug}/slots?date=AAAA-MM-DD&services=a,b&pro=id|any */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const r = await getAvailability(tenant, { serviceIds: q.services, professionalId: q.pro, date: q.date }).catch(bookingApiError);
  return NextResponse.json({
    date: q.date,
    durationMinutes: r.combo.durationMinutes,
    totalCents: r.combo.priceCents,
    slots: r.slots.map((s) => ({ minute: s.minute, startsAt: s.startsAt.toISOString(), professionalIds: s.professionalIds })),
  });
});
