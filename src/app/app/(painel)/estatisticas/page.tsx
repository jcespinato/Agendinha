import Link from "next/link";
import { Bars, Heatmap, LineChart } from "@/components/panel/Charts";
import { Card, cx } from "@/components/ui";
import { t } from "@/i18n";
import { dateRange } from "@/lib/slots";
import { formatMoney, localDateKey } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { UpgradeCard } from "@/components/panel/UpgradeCard";
import { hasPro } from "@/lib/plans";
import { statsCsv, statsReport, type Kpis } from "@/server/stats";
import { listCustomersWithStats } from "@/server/repo/customers";
import { formatPhone, waLink } from "@/lib/phone";

export const metadata = { title: "Estatísticas" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEYS = ["billedCents", "receivedCents", "appointments", "completed", "avgTicketCents", "newCustomers", "returningCustomers", "online", "noShowRate", "cancelRate"] as const;
const fmt = (k: keyof Kpis, v: number) => (k.endsWith("Cents") ? formatMoney(v) : k.endsWith("Rate") ? `${(v * 100).toFixed(1).replace(".", ",")}%` : String(v));
const MISSING_DAYS = 30;

function PeopleList({ title, hint, rows, unit, testid }: { title: string; hint: string; rows: { id: string; name: string; phone: string; n: number }[]; unit: (n: number) => string; testid: string }) {
  return (
    <Card className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <p className="text-xs text-muted">{hint}</p>
      {rows.length ? (
        <ol className="divide-y divide-line text-sm" data-testid={testid}>
          {rows.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <Link href={`/app/clientes/${c.id}`} className="block truncate font-medium hover:underline">{c.name}</Link>
                <a href={waLink(c.phone)} target="_blank" rel="noopener" className="text-xs text-accent-ink underline">{formatPhone(c.phone)}</a>
              </span>
              <span className="shrink-0 tabular-nums text-muted">{unit(c.n)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">{t("stats.empty")}</p>
      )}
    </Card>
  );
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManagerPanel();
  if (!hasPro(tenant.plan))
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold">{t("panel.nav.stats")}</h1>
        <UpgradeCard text={t("plans.upgradeStats")} business={tenant.name} />
      </div>
    );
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

  // Listas de clientes (identificados pelo WhatsApp): sumidos, quem mais marca e quem mais cancela.
  const custs = await listCustomersWithStats(tenant.id, { limit: 500 });
  const now = Date.parse(`${today}T12:00:00Z`);
  const away = custs
    .filter((c) => c.lastVisit && now - c.lastVisit.getTime() > MISSING_DAYS * 864e5)
    .map((c) => ({ ...c, n: Math.floor((now - c.lastVisit!.getTime()) / 864e5) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 10);
  const top = custs.filter((c) => c.bookings > 0).sort((a, b) => b.bookings - a.bookings || b.spentCents - a.spentCents).slice(0, 10).map((c) => ({ ...c, n: c.bookings }));
  const cancellers = custs.filter((c) => c.cancels > 0).sort((a, b) => b.cancels - a.cancels).slice(0, 10).map((c) => ({ ...c, n: c.cancels }));

  return (
    <div className="space-y-6">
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
      <div className="grid gap-4 lg:grid-cols-3">
        <PeopleList title={t("stats.awayTitle")} hint={t("stats.awayHint", { dias: MISSING_DAYS })} rows={away} unit={(n) => t("stats.daysAgo", { n })} testid="stats-away" />
        <PeopleList title={t("stats.topTitle")} hint={t("stats.topHint")} rows={top} unit={(n) => t("stats.times", { n })} testid="stats-top" />
        <PeopleList title={t("stats.cancelTitle")} hint={t("stats.cancelHint")} rows={cancellers} unit={(n) => t("stats.cancels", { n })} testid="stats-cancels" />
      </div>
    </div>
  );
}
