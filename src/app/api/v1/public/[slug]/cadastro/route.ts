import { NextResponse } from "next/server";
import { ApiError, handler } from "@/server/api";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { registerCustomer } from "@/server/booking";
import { bookingBody, ipFrom, publicTenant } from "@/server/public-api";

const body = bookingBody.pick({ site: true, name: true, phone: true, consent: true });

/** POST /api/v1/public/{slug}/cadastro: nome e WhatsApp do cliente antes de ver a agenda. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const tenant = await publicTenant((await ctx.params).slug);
  const b = body.parse(await req.json().catch(() => ({})));
  if (!b.consent) throw new ApiError(400, "consent_required", "Aceite receber as mensagens do seu horário pelo WhatsApp.");
  const ip = ipFrom(req);
  if (ip && (await hitRateLimit(`signup:ip:${ip}`, 20, 60 * 60_000))) throw new ApiError(429, "rate_limited", "Muitas tentativas. Tente de novo mais tarde.");
  await registerCustomer(tenant, b);
  return NextResponse.json({ ok: true, name: b.name, phone: b.phone }, { status: 201 });
});
