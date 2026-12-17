import { NextResponse } from "next/server";
import { runAfter } from "@/server/after";
import { onAppointmentEvent } from "@/server/messaging";
import { z } from "zod";
import { ApiError, handler } from "@/server/api";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { BookingError, canChange, cancelByToken, findByToken, rescheduleAppointment } from "@/server/booking";
import { bookingApiError, dateParam, ipFrom, publicTenant } from "@/server/public-api";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), reason: z.string().trim().max(300).nullable().optional() }),
  z.object({ action: z.literal("reschedule"), date: dateParam, minute: z.number().int().min(0).max(1440) }),
]);

type Ctx = { params: Promise<{ slug: string; token: string }> };

/** POST /api/v1/public/{slug}/manage/{token}: cancelar ou remarcar pelo link do cliente (RF-08). */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const { slug, token } = await ctx.params;
  const tenant = await publicTenant(slug);
  const ip = ipFrom(req);
  if (ip && (await hitRateLimit(`manage:ip:${ip}`, 30, 60 * 60_000))) throw new ApiError(429, "rate_limited", "Muitas tentativas.");
  const b = body.parse(await req.json().catch(() => ({})));
  try {
    if (b.action === "cancel") {
      await cancelByToken(tenant, token, b.reason ?? null);
      const a = await findByToken(tenant, token);
      if (a) runAfter(() => onAppointmentEvent(tenant, a.id, "cancelled"));
      return NextResponse.json({ ok: true });
    }
    const a = await findByToken(tenant, token);
    if (!a) throw new BookingError("not_found");
    if (!canChange(tenant, a.startsAt)) throw new BookingError("too_late_to_change");
    const r = await rescheduleAppointment(tenant, a.id, { date: b.date, minute: b.minute, professionalId: a.professionalId }, { origin: "customer" });
    runAfter(() => onAppointmentEvent(tenant, a.id, "rescheduled", { manageUrl: `/${tenant.slug}/meu-horario/${token}` }));
    return NextResponse.json({ ok: true, startsAt: r.startsAt.toISOString() });
  } catch (err) {
    bookingApiError(err);
  }
});
