import { NextResponse } from "next/server";
import { CORS, oauthError, preflight } from "@/server/mcp/http";
import { exchangeToken } from "@/server/mcp/oauth";

/** POST /oauth/token: troca código (PKCE) ou refresh token por tokens. */
export async function POST(req: Request) {
  try {
    const form = new URLSearchParams(await req.text());
    return NextResponse.json(await exchangeToken(form), { headers: { ...CORS, "Cache-Control": "no-store" } });
  } catch (err) {
    return oauthError(err);
  }
}
export const OPTIONS = preflight;
