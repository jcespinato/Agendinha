import { desc } from "drizzle-orm";
import { AutomationForm, WhatsappConnect } from "@/components/panel/Automations";
import { Badge, Card } from "@/components/ui";
import { withTenant } from "@/db/client";
import { messages } from "@/db/schema";
import { t } from "@/i18n";
import { COMPANY } from "@/lib/company";
import { formatPhone, waLink } from "@/lib/phone";
import { formatInZone } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { UpgradeCard } from "@/components/panel/UpgradeCard";
import { hasPro } from "@/lib/plans";
import { messageLimit, monthlyMessageCount } from "@/server/plan";
import { AUTOMATIONS, AVAILABLE, OWNER_KINDS, loadAutomations, type AutomationKind } from "@/server/messaging";
import { whatsappKind } from "@/server/whatsapp";
import { getConnection } from "@/server/whatsapp/connection";

export const metadata = { title: "Automações" };

const VARS = "{cliente} {negocio} {data} {hora} {servicos} {profissional} {link} {agendar}";

export default async function AutomationsPage() {
  const { tenant, support } = await requireManagerPanel();
  const pro = hasPro(tenant.plan);
  const [used, conn, auto, history] = await Promise.all([
    monthlyMessageCount(tenant.id),
    getConnection(tenant.id),
    withTenant(tenant.id, (tx) => loadAutomations(tx)),
    withTenant(tenant.id, (tx) => tx.select().from(messages).orderBy(desc(messages.createdAt)).limit(60)),
  ]);
  const tz = tenant.timezone;
  const kinds = [...AVAILABLE];
  const cloud = whatsappKind() === "cloud";
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.automations")}</h1>
      {pro ? (
        <p className="text-sm text-muted" data-testid="message-usage">
          {used > messageLimit() ? t("plans.usageOver", { limite: messageLimit() }) : t("plans.usage", { n: used, limite: messageLimit() })}
        </p>
      ) : (
        <UpgradeCard text={t("plans.upgradeAutomations")} business={tenant.name} />
      )}
      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("automations.whatsapp")}</h2>
        {whatsappKind() === "memory" ? <p className="rounded-2xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">{t("automations.simulated")}</p> : null}
        {cloud ? (
          <p className="rounded-2xl bg-ok/10 px-3 py-2 text-sm" data-testid="whatsapp-cloud">
            {t("automations.cloudOn", { numero: process.env.WHATSAPP_CLOUD_DISPLAY_NUMBER ? ` (${process.env.WHATSAPP_CLOUD_DISPLAY_NUMBER})` : "" })}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">{t("automations.whatsappHint")}</p>
            <WhatsappConnect state={conn?.status ?? "disconnected"} phone={conn?.phone ?? null} />
            <p className="text-xs text-muted">{t("automations.risk")}</p>
          </>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-semibold">{t("automations.list")}</h2>
        <p className="text-sm text-muted">{t("automations.rules")}</p>
        {support ? null : (
          <p className="rounded-2xl bg-accent-soft px-4 py-3 text-sm" data-testid="automations-managed">
            {t("automations.managed")}{" "}
            <a href={waLink(COMPANY.whatsapp, t("automations.managedMessage", { negocio: tenant.name }))} target="_blank" rel="noopener" className="font-semibold underline">
              {t("automations.managedCta")}
            </a>
          </p>
        )}
        {cloud ? <p className="text-sm text-muted">{t("automations.cloudTexts")}</p> : null}
        {kinds.map((k) => {
          const a = auto.get(k)!;
          return (
            <details key={k} className="rounded-2xl border border-line" data-testid="automation">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2">
                <span className="font-medium">{t(`automations.kinds.${k}`)}</span>
                <span className="flex items-center gap-2">
                  {OWNER_KINDS.has(k) ? <Badge>{t("automations.forOwner")}</Badge> : null}
                  <Badge tone={a.enabled ? "ok" : "neutral"}>{a.enabled ? t("automations.on") : t("automations.off")}</Badge>
                </span>
              </summary>
              <div className="border-t border-line p-4">
                {support ? (
                  <AutomationForm kind={k} enabled={a.enabled} template={a.template} config={a.config} vars={k.startsWith("charge") || k === "owner_weekly_charges" ? "{cliente} {negocio} {valor} {pix} {vencimento}" : VARS} />
                ) : (
                  <p className="whitespace-pre-line rounded-2xl bg-background p-3 text-sm text-muted">{a.template}</p>
                )}
              </div>
            </details>
          );
        })}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("automations.history")}</h2>
        <ul className="divide-y divide-line text-sm" data-testid="message-history">
          {history.map((m) => (
            <li key={m.id} className="space-y-1 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {m.direction === "in" ? "← " : "→ "}
                  {formatPhone(m.toPhone)} · {m.kind in AUTOMATIONS ? t(`automations.kinds.${m.kind as AutomationKind}`) : m.kind === "inbound" ? t("automations.inbound") : t("automations.reply")}
                </span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {formatInZone(m.sentAt ?? m.scheduledFor, "dd/MM HH:mm", tz)}
                  <Badge tone={m.status === "sent" ? "ok" : m.status === "queued" ? "warn" : "danger"}>{t(`automations.status.${m.status}`)}</Badge>
                </span>
              </div>
              <p className="text-muted">{m.body}</p>
              {m.error ? <p className="text-xs text-danger">{m.error}</p> : null}
              {m.direction === "out" && m.status !== "sent" ? (
                <a href={waLink(m.toPhone, m.body)} target="_blank" rel="noopener" className="text-xs font-semibold text-accent-ink underline">{t("automations.sendManually")}</a>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
