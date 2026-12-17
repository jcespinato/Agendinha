import { NextResponse } from "next/server";
import { CORS, preflight } from "@/server/mcp/http";
import { revokeToken } from "@/server/mcp/oauth";

/** POST /oauth/revoke (RFC 7009): sempre 200. */
export async function POST(req: Request) {
  const t = new URLSearchParams(await req.text()).get("token");
  if (t) await revokeToken(t);
  return new NextResponse(null, { status: 200, headers: CORS });
}
export const OPTIONS = preflight;
