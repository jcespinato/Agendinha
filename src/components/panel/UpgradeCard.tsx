import { Card, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { COMPANY } from "@/lib/company";
import { waLink } from "@/lib/phone";

/** Aviso de recurso do plano Profissional, com pedido de troca pelo WhatsApp da Mozzatech. */
export function UpgradeCard({ text, business }: { text: string; business: string }) {
  return (
    <Card className="space-y-3 border-accent/40" data-testid="upgrade-card">
      <h2 className="font-display text-xl font-semibold">{t("plans.upgradeTitle")}</h2>
      <p className="text-sm text-muted">{text}</p>
      <a href={waLink(COMPANY.whatsapp, t("plans.upgradeMessage", { negocio: business }))} target="_blank" rel="noopener" className={buttonClass("primary")}>
        {t("plans.upgradeCta")}
      </a>
    </Card>
  );
}
