import { Card, buttonClass } from "@/components/ui";
import { withTenant } from "@/db/client";
import { t } from "@/i18n";
import { formatPhone, waLink } from "@/lib/phone";
import { formatInZone } from "@/lib/time";
import { env } from "@/lib/env";
import { requireManagerPanel } from "@/server/context";
import { loadAutomations, missingCustomers, render } from "@/server/messaging";

export const metadata = { title: "Clientes sumidos" };

export default async function MissingPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { tenant } = await requireManagerPanel();
  const sp = await searchParams;
  const { list, template, days } = await withTenant(tenant.id, async (tx) => {
    const auto = (await loadAutomations(tx)).get("missing")!;
    const d = Math.min(Math.max(Number(sp.dias) || auto.config.days || 30, 7), 365);
    return { list: await missingCustomers(tx, d), template: auto.template, days: d };
  });
  const link = `${env().APP_URL.replace(/\/$/, "")}/${tenant.slug}`;
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.missing")}</h1>
      <Card className="space-y-2 text-sm">
        <p className="text-muted">{t("missing.hint", { dias: days })}</p>
        <form className="flex items-center gap-2">
          <label className="flex items-center gap-2">
            {t("missing.days")}
            <select name="dias" defaultValue={days} className="min-h-10 rounded-xl border border-line bg-surface px-2">
              {[15, 30, 45, 60, 90, 180].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <button className={buttonClass("secondary")} type="submit">{t("list.filter")}</button>
        </form>
      </Card>
      <Card className="p-0">
        {list.length === 0 ? <p className="p-5 text-sm text-muted">{t("missing.none")}</p> : null}
        <ul className="divide-y divide-line" data-testid="missing-list">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <span>
                <span className="block font-medium">{c.name}</span>
                <span className="text-muted">{formatPhone(c.phone)} · {t("missing.lastVisit", { data: formatInZone(c.lastVisit, "dd/MM/yyyy", tenant.timezone) })}</span>
              </span>
              <a className={buttonClass("primary")} href={waLink(c.phone, render(template, { cliente: c.name.split(" ")[0], negocio: tenant.name, agendar: link }))} target="_blank" rel="noopener">
                {t("missing.callBack")}
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
