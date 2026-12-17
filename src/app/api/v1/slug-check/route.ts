import { NextResponse } from "next/server";
import { handler } from "@/server/api";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { checkSlug } from "@/server/tenants";

/** GET /api/v1/slug-check?slug=: verificação em tempo real no cadastro (SDD §9, onboarding). */
export const GET = handler(async (req: Request) => {
  const slug = (new URL(req.url).searchParams.get("slug") ?? "").toLowerCase();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (await hitRateLimit(`slug:${ip}`, 120, 60_000)) {
    return NextResponse.json({ available: false, problem: "rate_limited" }, { status: 429 });
  }
  const problem = await checkSlug(slug);
  return NextResponse.json({ available: problem === null, problem });
});
