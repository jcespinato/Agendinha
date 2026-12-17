import { NextResponse } from "next/server";
import { protectedResourceMetadata } from "@/server/mcp/oauth";

/** GET /.well-known/oauth-protected-resource (RFC 9728). */
export function GET() {
  return NextResponse.json(protectedResourceMetadata(), { headers: { "Access-Control-Allow-Origin": "*" } });
}
