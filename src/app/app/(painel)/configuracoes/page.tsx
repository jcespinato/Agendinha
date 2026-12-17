import QRCode from "qrcode";
import { ProfileEditor } from "@/components/admin/BusinessEditor";
import { CopyLink } from "@/components/admin/CopyLink";
import { RulesForm } from "@/components/panel/RulesForm";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { env } from "@/lib/env";
import { requireManagerPanel } from "@/server/context";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const { tenant } = await requireManagerPanel();
  const url = `${env().APP_URL.replace(/\/$/, "")}/${tenant.slug}`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: "#14151c", light: "#ffffff" } });
  const bio = t("settings.bioText", { nome: tenant.name, link: url });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.settings")}</h1>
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
        <h2 className="font-display text-xl font-semibold">{t("settings.appearance")}</h2>
        <p className="text-sm text-muted">{t("settings.appearanceHint")}</p>
        <ProfileEditor biz={tenant} />
      </Card>
    </div>
  );
}
