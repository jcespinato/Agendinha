import { NextResponse } from "next/server";
import { runAfter } from "@/server/after";
import { onAppointmentEvent } from "@/server/messaging";
import { ApiError, handler } from "@/server/api";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { createBooking } from "@/server/booking";
import { bookingApiError, bookingBody, ipFrom, publicTenant } from "@/server/public-api";

/** POST /api/v1/public/{slug}/bookings: cria a reserva do cliente (RF-03, RF-06). */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const body = bookingBody.parse(await req.json().catch(() => ({})));
  if (!body.consent) throw new ApiError(400, "consent_required", "Aceite receber avisos sobre o seu horário para continuar.");
  const ip = ipFrom(req);
  if ((ip && (await hitRateLimit(`book:ip:${ip}`, 20, 60 * 60_000))) || (await hitRateLimit(`book:phone:${tenant.id}:${body.phone}`, 6, 60 * 60_000))) {
    throw new ApiError(429, "rate_limited", "Muitas tentativas. Tente de novo mais tarde.");
  }
  const r = await createBooking(tenant, { ...body, origin: "online", ip }).catch(bookingApiError);
  const manageUrl = r.manageToken ? `/${tenant.slug}/meu-horario/${r.manageToken}` : null;
  if (r.manageToken) runAfter(() => onAppointmentEvent(tenant, r.appointmentId, "created", { manageUrl }));
  return NextResponse.json(
    {
      appointmentId: r.appointmentId,
      status: r.status,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      professionalName: r.professionalName,
      services: r.services,
      totalCents: r.totalCents,
      discountCents: r.discountCents,
      manageUrl,
    },
    { status: 201 },
  );
});
