import { NextResponse } from "next/server";
import { ApiError, handler } from "@/server/api";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { joinWaitlist } from "@/server/messaging";
import { bookingBody, ipFrom, publicTenant } from "@/server/public-api";

const body = bookingBody.pick({ serviceIds: true, professionalId: true, date: true, name: true, phone: true, consent: true });

/** POST /api/v1/public/{slug}/waitlist: entra na lista de espera do dia (RF-10). */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const b = body.parse(await req.json().catch(() => ({})));
  if (!b.consent) throw new ApiError(400, "consent_required", "Aceite receber o aviso pelo WhatsApp.");
  const ip = ipFrom(req);
  if (ip && (await hitRateLimit(`waitlist:ip:${ip}`, 10, 60 * 60_000))) throw new ApiError(429, "rate_limited", "Muitas tentativas.");
  const id = await joinWaitlist(tenant, { ...b, professionalId: b.professionalId ?? null });
  if (!id) throw new ApiError(400, "invalid_services", "Escolha serviços válidos.");
  return NextResponse.json({ ok: true }, { status: 201 });
});
