import { NextResponse } from "next/server";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { CORS, oauthError, preflight } from "@/server/mcp/http";
import { registerClient } from "@/server/mcp/oauth";
import { ipFrom } from "@/server/public-api";

/** POST /oauth/register: registro dinâmico de cliente (RFC 7591). */
export async function POST(req: Request) {
  try {
    const ip = ipFrom(req) ?? "local";
    if (await hitRateLimit(`oauth:register:${ip}`, 20, 60 * 60_000)) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: CORS });
    const body = await req.json().catch(() => ({}));
    return NextResponse.json(await registerClient(body), { status: 201, headers: CORS });
  } catch (err) {
    return oauthError(err);
  }
}
export const OPTIONS = preflight;
