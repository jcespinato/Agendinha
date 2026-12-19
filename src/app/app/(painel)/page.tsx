import Link from "next/link";
import { InstallApp } from "@/components/booking/InstallApp";
import { Badge, Card } from "@/components/ui";
import { t } from "@/i18n";
import { formatInZone, formatMoney } from "@/lib/time";
import { requirePanel } from "@/server/context";
import { lowStock, receivables } from "@/server/finance";
import { loadDashboard } from "@/server/repo/dashboard";

export const metadata = { title: "Início" };

export default async function PanelHome({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { senha } = await searchParams;
  const { tenant } = await requirePanel();
  const tz = tenant.timezone;
  const { now, today: active, upcomingCount, services, professionals, customerCount, onboarding } = await loadDashboard(tenant);
  const pendingSteps = onboarding.filter((o) => !o.done);
  const { role } = await requirePanel();
  const manager = role !== "professional";
  const open = manager ? (await receivables(tenant)).reduce((s, r) => s + r.balanceCents, 0) : 0;
  const low = manager ? await lowStock(tenant.id) : [];

  return (
    <>
      {senha === "ok" ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-medium text-ok" role="status" data-testid="password-changed">
          ✓ {t("password.changed")}
        </p>
      ) : null}
      <InstallApp name={tenant.name} iconUrl={`/${tenant.slug}/icone/192`} storageKey="install-later:painel" hint={t("install.hintPanel")} />
      {pendingSteps.length ? (
        <Card className="space-y-3 bg-accent-soft" >
          <h2 className="font-display text-lg font-semibold">{t("onboarding.title")}</h2>
          <ol className="space-y-2" data-testid="onboarding">
            {onboarding.map((o, i) => (
              <li key={o.key} className="flex items-center gap-3 text-sm">
                <span className={o.done ? "grid size-7 place-items-center rounded-full bg-ok text-white" : "grid size-7 place-items-center rounded-full border border-line bg-surface"}>{o.done ? "✓" : i + 1}</span>
                {o.done ? <span className="text-muted line-through">{t(`onboarding.${o.key}`)}</span> : <Link href={o.href} className="font-medium underline">{t(`onboarding.${o.key}`)}</Link>}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
      {open > 0 || low.length ? (
        <div className="flex flex-wrap gap-2 text-sm" data-testid="finance-alerts">
          {open > 0 ? (
            <Link href="/app/financeiro" className="rounded-full border border-line bg-surface px-4 py-2 font-medium">
              💰 {t("finance.openReceivables", { valor: formatMoney(open) })}
            </Link>
          ) : null}
          {low.length ? (
            <Link href="/app/produtos" className="rounded-full border border-warn/40 bg-surface px-4 py-2 font-medium">
              📦 {t("finance.lowStock", { lista: low.map((p) => `${p.name} (${p.stock})`).join(", ") })}
            </Link>
          ) : null}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [t("panel.home.today"), active.length],
          [t("panel.home.upcoming"), upcomingCount],
          [t("panel.home.customers"), customerCount],
          [t("panel.home.professionals"), professionals.length],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 font-display text-3xl font-semibold">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="font-display text-xl font-semibold">
          {t("panel.home.today")} · {formatInZone(now, "EEEE, d 'de' MMMM", tz)}
        </h2>
        {active.length === 0 ? (
          <p className="mt-3 text-muted">{t("panel.home.none")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line" data-testid="today-list">
            {active.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {formatInZone(a.startsAt, "HH:mm", tz)} · {a.customerName}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {a.services.join(" + ")} · {a.professionalName} · {formatMoney(a.totalCents)}
                  </p>
                </div>
                <Badge tone={a.status === "confirmed" ? "ok" : "neutral"}>{t(`status.${a.status}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-xl font-semibold">{t("panel.home.services")}</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <li key={s.id} className="rounded-2xl bg-accent-soft px-4 py-3 text-sm">
              <span className="font-medium">{s.name}</span> · {s.durationMinutes} min · {formatMoney(s.priceCents)}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
