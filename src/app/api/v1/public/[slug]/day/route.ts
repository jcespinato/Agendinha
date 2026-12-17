import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/api";
import { getServicesForDay } from "@/server/booking";
import { dateParam, proParam, publicTenant } from "@/server/public-api";

const query = z.object({ date: dateParam, pro: proParam });

/** GET /api/v1/public/{slug}/day?date=AAAA-MM-DD&pro=id|any: serviços com horário no dia. */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return NextResponse.json({ date: q.date, services: await getServicesForDay(tenant, q.date, q.pro) });
});
