import Link from "next/link";
import { Bars, Heatmap, LineChart } from "@/components/panel/Charts";
import { Card, cx } from "@/components/ui";
import { t } from "@/i18n";
import { dateRange } from "@/lib/slots";
import { formatMoney, localDateKey } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { statsCsv, statsReport, type Kpis } from "@/server/stats";

export const metadata = { title: "Estatísticas" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEYS = ["billedCents", "receivedCents", "appointments", "completed", "avgTicketCents", "newCustomers", "returningCustomers", "online", "noShowRate", "cancelRate"] as const;
const fmt = (k: keyof Kpis, v: number) => (k.endsWith("Cents") ? formatMoney(v) : k.endsWith("Rate") ? `${(v * 100).toFixed(1).replace(".", ",")}%` : String(v));
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManagerPanel();
  const sp = await searchParams;
  const today = localDateKey(new Date(), tenant.timezone);
  const preset = sp.p && ["7", "30", "90"].includes(sp.p) ? Number(sp.p) : null;
  let from = sp.de && DATE.test(sp.de) ? sp.de : dateRange(today, 1)[0];
  let to = sp.ate && DATE.test(sp.ate) ? sp.ate : today;
  if (preset || !sp.de) {
    const n = preset ?? 30;
    from = new Date(Date.parse(`${today}T12:00:00Z`) - (n - 1) * 864e5).toISOString().slice(0, 10);
    to = today;
  }
  if (to < from) to = from;
  const r = await statsReport(tenant, from, to);
  const csv = `data:text/csv;charset=utf-8,${encodeURIComponent("\uFEFF" + statsCsv(r))}`;
  const days = t("stats.weekdays").split(",");

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.stats")}</h1>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        {(["7", "30", "90"] as const).map((p) => (
          <Link key={p} href={`/app/estatisticas?p=${p}`} className={cx("inline-flex min-h-11 items-center rounded-full border px-4", (preset ?? (!sp.de ? 30 : 0)) === Number(p) ? "border-accent bg-accent text-accent-contrast" : "border-line")}>
            {t(`stats.presets.${p}`)}
          </Link>
        ))}
        <form className="flex flex-wrap items-end gap-2">
          <input className="min-h-11 rounded-2xl border border-line bg-surface px-3" type="date" name="de" defaultValue={from} aria-label={t("finance.from")} />
          <input className="min-h-11 rounded-2xl border border-line bg-surface px-3" type="date" name="ate" defaultValue={to} aria-label={t("finance.to")} />
          <button className="min-h-11 rounded-full border border-line px-4">{t("finance.apply")}</button>
        </form>
        <a href={csv} download={`estatisticas-${from}-${to}.csv`} className="ml-auto inline-flex min-h-11 items-center font-semibold text-accent-ink underline">
          {t("stats.export")}
        </a>
      </div>
      <p className="text-sm text-muted">{t("stats.hint", { de: br(r.prev.from), ate: br(r.prev.to) })}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="kpis">
        {KEYS.map((k) => {
          const cur = r.current[k];
          const prev = r.previous[k];
          const diff = prev ? (cur - prev) / prev : null;
          const good = k.endsWith("Rate") ? (diff ?? 0) <= 0 : (diff ?? 0) >= 0;
          return (
            <Card key={k} className="p-4">
              <p className="text-xs text-muted">{t(`stats.k.${k}`)}</p>
              <p className="font-display text-lg font-semibold">{fmt(k, cur)}</p>
              <p className={cx("text-xs", diff === null ? "text-muted" : good ? "text-ok" : "text-danger")}>
                {diff === null ? "—" : `${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff * 100).toFixed(0)}%`} <span className="text-muted">{t("stats.vs")}</span>
              </p>
            </Card>
          );
        })}
      </div>
      <Card className="space-y-2">
        <h2 className="font-semibold">{t("stats.revenue")}</h2>
        <LineChart data={r.revenueByDay} label={t("stats.revenue")} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Tabela</summary>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
            {r.revenueByDay.map((d) => (
              <li key={d.date} className="flex justify-between">
                <span>{br(d.date)}</span>
                <span>{formatMoney(d.cents)}</span>
              </li>
            ))}
          </ul>
        </details>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="font-semibold">{t("stats.heat")}</h2>
          {r.heat.flat().some(Boolean) ? <Heatmap grid={r.heat} days={days} label={t("stats.heat")} /> : <p className="text-sm text-muted">{t("stats.empty")}</p>}
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">{t("stats.topServices")}</h2>
          {r.topServices.length ? <Bars label={t("stats.topServices")} rows={r.topServices.map((s) => ({ name: s.name, value: Number(s.count), text: `${s.count} · ${formatMoney(Number(s.cents))}` }))} /> : <p className="text-sm text-muted">{t("stats.empty")}</p>}
          <h2 className="pt-2 font-semibold">{t("stats.byPro")}</h2>
          {r.byPro.length ? <Bars label={t("stats.byPro")} rows={r.byPro.map((p) => ({ name: p.name, value: Number(p.count), text: String(p.count) }))} /> : <p className="text-sm text-muted">{t("stats.empty")}</p>}
          <p className="text-xs text-muted">{t("stats.customersTotal", { n: r.totalCustomers })}</p>
        </Card>
      </div>
    </div>
  );
}
