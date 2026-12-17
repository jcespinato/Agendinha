import { NextResponse } from "next/server";
import { authServerMetadata } from "@/server/mcp/oauth";

/** GET /.well-known/oauth-authorization-server (RFC 8414). */
export function GET() {
  return NextResponse.json(authServerMetadata(), { headers: { "Access-Control-Allow-Origin": "*" } });
}
