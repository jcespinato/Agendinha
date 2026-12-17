import { buttonClass, Card } from "@/components/ui";
import { t } from "@/i18n";
import { authorizeAction } from "@/server/actions/oauth";
import { requireUser } from "@/server/context";
import { checkAuthorize } from "@/server/mcp/oauth";
import { listUserMemberships } from "@/server/tenants";

export const metadata = { title: "Conectar assistente", robots: { index: false } };

const KEYS = ["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope"] as const;

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const v = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const qs = new URLSearchParams(KEYS.filter((k) => v(k)).map((k) => [k, v(k)]));
  const session = await requireUser(`/oauth/autorizar?${qs.toString()}`);

  let appName: string | null = null;
  if (v("response_type") === "code" || v("client_id")) {
    try {
      const client = await checkAuthorize({ clientId: v("client_id"), redirectUri: v("redirect_uri"), codeChallenge: v("code_challenge"), method: v("code_challenge_method"), state: v("state") || null, scope: v("scope") || null });
      appName = client.name;
    } catch {
      appName = null;
    }
  }
  const list = (await listUserMemberships(session.user.id)).filter((m) => m.role !== "professional");

  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <h1 className="font-display text-3xl font-semibold">{t("assistant.consentTitle")}</h1>
      {!appName || v("erro") ? (
        <Card className="mt-6">
          <p>{t("assistant.invalid")}</p>
        </Card>
      ) : list.length === 0 ? (
        <Card className="mt-6">
          <p>{t("assistant.noBusiness")}</p>
        </Card>
      ) : (
        <form action={authorizeAction} className="mt-6 space-y-5">
          <p className="text-muted">{t("assistant.consentText", { app: appName })}</p>
          {KEYS.map((k) => (
            <input key={k} type="hidden" name={k} value={v(k)} />
          ))}
          <fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">{t("assistant.chooseBusiness")}</legend>
            {list.map((m, i) => (
              <label key={m.tenantId} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <input type="radio" name="tenantId" value={m.tenantId} defaultChecked={i === 0} />
                <span>
                  <span className="block font-semibold">{m.name}</span>
                  <span className="text-sm text-muted">/{m.slug}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex gap-3">
            <button name="decision" value="allow" className={buttonClass("primary", "flex-1")}>
              {t("assistant.allow")}
            </button>
            <button name="decision" value="deny" className={buttonClass("secondary", "flex-1")}>
              {t("assistant.deny")}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
