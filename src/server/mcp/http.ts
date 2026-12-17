import { NextResponse } from "next/server";
import { OAuthError } from "./oauth";

export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

export function oauthError(err: unknown) {
  if (err instanceof OAuthError) {
    const status = err.error === "invalid_client" ? 401 : 400;
    return NextResponse.json({ error: err.error, error_description: err.description }, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
  console.error(err);
  return NextResponse.json({ error: "server_error" }, { status: 500, headers: CORS });
}

export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });
