"use server";

import { redirect } from "next/navigation";
import { requireUser } from "../context";
import { checkAuthorize, issueCode, OAuthError, type AuthorizeParams } from "../mcp/oauth";

function params(form: FormData): AuthorizeParams {
  const g = (k: string) => String(form.get(k) ?? "");
  return { clientId: g("client_id"), redirectUri: g("redirect_uri"), codeChallenge: g("code_challenge"), method: g("code_challenge_method"), state: g("state") || null, scope: g("scope") || null };
}

/** Botões da tela de consentimento: Autorizar gera o código; Negar volta com access_denied. */
export async function authorizeAction(form: FormData) {
  const session = await requireUser("/app");
  const p = params(form);
  let target: string;
  if (form.get("decision") !== "allow") {
    await checkAuthorize(p);
    const u = new URL(p.redirectUri);
    u.searchParams.set("error", "access_denied");
    if (p.state) u.searchParams.set("state", p.state);
    target = u.toString();
  } else {
    try {
      target = await issueCode(p, session.user.id, String(form.get("tenantId") ?? ""));
    } catch (err) {
      if (err instanceof OAuthError) redirect("/oauth/autorizar?erro=1");
      throw err;
    }
  }
  redirect(target);
}
