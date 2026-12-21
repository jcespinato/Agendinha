import QRCode from "qrcode";
import { ProfileEditor } from "@/components/admin/BusinessEditor";
import { CopyLink } from "@/components/admin/CopyLink";
import { AppearanceEditor } from "@/components/panel/AppearanceEditor";
import { RulesForm } from "@/components/panel/RulesForm";
import { PixForm } from "@/components/panel/Finance";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { env } from "@/lib/env";
import { requireManagerPanel } from "@/server/context";
import { revokeAssistantAction } from "@/server/actions/settings";
import { listConnections } from "@/server/mcp/oauth";
import { UpgradeCard } from "@/components/panel/UpgradeCard";
import { hasPro } from "@/lib/plans";
import { formatInZone } from "@/lib/time";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const { tenant } = await requireManagerPanel();
  const url = `${env().APP_URL.replace(/\/$/, "")}/${tenant.slug}`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: "#14151c", light: "#ffffff" } });
  const connections = await listConnections(tenant.id);
  const mcpUrl = `${env().APP_URL.replace(/\/$/, "")}/mcp`;
  const bio = t("settings.bioText", { nome: tenant.name, link: url });
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.settings")}</h1>
      <Card className="space-y-3" data-testid="appearance">
        <h2 className="font-display text-xl font-semibold">{t("settings.appearanceTitle")}</h2>
        <p className="text-sm text-muted">{t("settings.appearanceIntro")}</p>
        <AppearanceEditor biz={{ name: tenant.name, primaryColor: tenant.primaryColor, font: tenant.font, logoUrl: tenant.logoUrl, coverUrl: tenant.coverUrl, background: tenant.background, backgroundUrl: tenant.backgroundUrl }} />
      </Card>
      <Card className="space-y-4">
        <h2 className="font-display text-xl font-semibold">{t("settings.share")}</h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={t("settings.qrAlt")} className="size-48 rounded-2xl border border-line" data-testid="qr" />
          <div className="min-w-0 flex-1 space-y-3 text-sm">
            <CopyLink url={url} />
            <p className="text-muted">{t("settings.qrHint")}</p>
            <a href={qr} download={`qrcode-${tenant.slug}.png`} className="inline-block font-semibold text-accent-ink underline">{t("settings.downloadQr")}</a>
            <div>
              <p className="font-semibold">{t("settings.bio")}</p>
              <p className="mt-1 whitespace-pre-line rounded-2xl bg-accent-soft p-3">{bio}</p>
            </div>
          </div>
        </div>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("settings.rules")}</h2>
        <RulesForm rules={tenant} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("finance.pixTitle")}</h2>
        <PixForm pixKey={tenant.pixKey ?? ""} pixHolder={tenant.pixHolder ?? ""} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("settings.businessData")}</h2>
        <p className="text-sm text-muted">{t("settings.appearanceHint")}</p>
        <ProfileEditor biz={tenant} simple />
      </Card>
      {!hasPro(tenant.plan) ? <UpgradeCard text={t("plans.upgradeAssistant")} business={tenant.name} /> : (
      <Card className="space-y-3" >
        <h2 className="font-display text-xl font-semibold">{t("assistant.sectionTitle")}</h2>
        <p className="text-sm text-muted">{t("assistant.sectionText")}</p>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>{t("assistant.step1")}</li>
          <li>
            {t("assistant.step2")}
            <div className="mt-1">
              <CopyLink url={mcpUrl} />
            </div>
          </li>
          <li>{t("assistant.step3")}</li>
        </ol>
        <h3 className="pt-2 font-semibold">{t("assistant.connected")}</h3>
        {connections.length === 0 ? (
          <p className="text-sm text-muted">{t("assistant.none")}</p>
        ) : (
          <ul className="space-y-2" data-testid="assistant-connections">
            {connections.map((c) => (
              <li key={c.clientId} className="flex items-center justify-between gap-3 rounded-2xl border border-line p-3 text-sm">
                <span>
                  <span className="block font-semibold">{c.name}</span>
                  <span className="text-muted">{t("assistant.since", { data: formatInZone(c.since, "dd/MM/yyyy", tenant.timezone) })}</span>
                </span>
                <form action={revokeAssistantAction}>
                  <input type="hidden" name="clientId" value={c.clientId} />
                  <button className="font-semibold text-danger underline">{t("assistant.revoke")}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
      )}
    </div>
  );
}
