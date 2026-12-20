import Link from "next/link";
import { ExpenseForm, RemoveExpense } from "@/components/panel/Finance";
import { Card, cx } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone, waLink } from "@/lib/phone";
import { formatInZone, formatMoney, localDateKey } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { cashReport, commissionReport, receivables, type Receivable } from "@/server/finance";
import { chargeMessage } from "@/server/messaging";
import type { Tenant } from "@/server/tenants";

export const metadata = { title: "Financeiro" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TABS = [
  { key: "receber", label: "finance.tabs.receivables" },
  { key: "caixa", label: "finance.tabs.cash" },
  { key: "comissoes", label: "finance.tabs.commissions" },
] as const;
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManagerPanel();
  const sp = await searchParams;
  const tab = TABS.find((x) => x.key === sp.aba)?.key ?? "receber";
  const today = localDateKey(new Date(), tenant.timezone);
  const from = sp.de && DATE.test(sp.de) ? sp.de : `${today.slice(0, 8)}01`;
  const to = sp.ate && DATE.test(sp.ate) && sp.ate >= from ? sp.ate : today;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.finance")}</h1>
      <nav className="flex gap-2">
        {TABS.map((x) => (
          <Link key={x.key} href={`/app/financeiro?aba=${x.key}`} aria-current={tab === x.key ? "page" : undefined} className={cx("inline-flex min-h-11 items-center rounded-full border px-4 text-sm", tab === x.key ? "border-accent bg-accent text-accent-contrast" : "border-line")}>
            {t(x.label)}
          </Link>
        ))}
      </nav>
      {tab !== "receber" ? (
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <input type="hidden" name="aba" value={tab} />
          <label className="space-y-1">
            <span className="block">{t("finance.from")}</span>
            <input className="min-h-11 rounded-2xl border border-line bg-surface px-3" type="date" name="de" defaultValue={from} />
          </label>
          <label className="space-y-1">
            <span className="block">{t("finance.to")}</span>
            <input className="min-h-11 rounded-2xl border border-line bg-surface px-3" type="date" name="ate" defaultValue={to} />
          </label>
          <button className="min-h-11 rounded-full border border-line px-4">{t("finance.apply")}</button>
        </form>
      ) : null}
      {tab === "receber" ? <Receivables list={await receivables(tenant)} tenant={tenant} /> : null}
      {tab === "caixa" ? <Cash report={await cashReport(tenant, from, to)} today={today} tz={tenant.timezone} /> : null}
      {tab === "comissoes" ? <Commissions rows={await commissionReport(tenant, from, to)} /> : null}
    </div>
  );
}

/** Uma linha por cliente no grupo, somando os atendimentos em aberto. */
function byCustomer(rows: Receivable[]) {
  const map = new Map<string, { customerId: string; customerName: string; customerPhone: string; chargesOff: boolean; total: number; items: Receivable[] }>();
  for (const r of rows) {
    const c = map.get(r.customerId) ?? { customerId: r.customerId, customerName: r.customerName, customerPhone: r.customerPhone, chargesOff: r.chargesOff, total: 0, items: [] };
    c.total += r.balanceCents;
    c.items.push(r);
    map.set(r.customerId, c);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

function Receivables({ list, tenant }: { list: Receivable[]; tenant: Tenant }) {
  if (!list.length) return <Card>{t("finance.nothingToReceive")}</Card>;
  const total = list.reduce((s, r) => s + r.balanceCents, 0);
  // A cobrança leva tudo o que o cliente deve, somando os grupos.
  const owed = new Map<string, number>();
  for (const r of list) owed.set(r.customerId, (owed.get(r.customerId) ?? 0) + r.balanceCents);
  return (
    <div className="space-y-4" data-testid="receivables">
      <p className="font-semibold">{t("finance.totalOpen", { valor: formatMoney(total) })}</p>
      {tenant.pixKey ? null : (
        <p className="rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          {t("finance.pixMissing")}{" "}
          <Link href="/app/configuracoes" className="font-semibold underline">
            {t("finance.pixMissingLink")}
          </Link>
        </p>
      )}
      {(["overdue", "today", "nodate", "upcoming"] as const).map((g) => {
        const rows = list.filter((r) => r.group === g);
        if (!rows.length) return null;
        return (
          <Card key={g} className="space-y-2">
            <h2 className={cx("font-display text-lg font-semibold", g === "overdue" && "text-danger")}>
              {t(`finance.groups.${g}`)} · {formatMoney(rows.reduce((s, r) => s + r.balanceCents, 0))}
            </h2>
            <ul className="divide-y divide-line">
              {byCustomer(rows).map((c) => (
                <li key={c.customerId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <span>
                    <Link href={c.items.length === 1 ? `/app/atendimento/${c.items[0].appointmentId}` : `/app/clientes/${c.customerId}`} className="font-semibold underline">
                      {c.customerName}
                    </Link>
                    <span className="block text-muted">
                      {formatPhone(c.customerPhone)} · {c.items.map((r) => (r.dueDate ? t("finance.dueOn", { data: br(r.dueDate) }) : t("finance.serviceOn", { data: br(r.serviceDate) }))).join(", ")}
                      {c.chargesOff ? ` · ${t("finance.chargesOff")}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <strong>{formatMoney(c.total)}</strong>
                    <a
                      href={waLink(c.customerPhone, chargeMessage(tenant, c.customerName, owed.get(c.customerId) ?? c.total))}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#25d366] px-4 text-sm font-semibold text-[#0b2e17]"
                      data-testid="charge-whatsapp"
                    >
                      {t("finance.chargeNow")}
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

function Cash({ report, today, tz }: { report: Awaited<ReturnType<typeof cashReport>>; today: string; tz: string }) {
  return (
    <div className="space-y-4" data-testid="cash">
      <p className="text-sm text-muted">{t("finance.cashHint")}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          [t("finance.receivedTotal"), report.received],
          [t("finance.spent"), report.spent],
          [t("finance.profit"), report.profit],
        ].map(([label, v]) => (
          <Card key={label as string} className="p-4">
            <p className="text-xs text-muted">{label}</p>
            <p className={cx("font-display text-lg font-semibold", (v as number) < 0 && "text-danger")}>{formatMoney(v as number)}</p>
          </Card>
        ))}
      </div>
      <Card className="space-y-2">
        <h2 className="font-semibold">{t("finance.byMethod")}</h2>
        <ul className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-5">
          {Object.entries(report.byMethod).map(([m, v]) => (
            <li key={m} className="rounded-2xl bg-accent-soft px-3 py-2">
              <span className="block text-muted">{t(`finance.methods.${m as "pix"}`)}</span>
              {formatMoney(v)}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">{t("finance.receipts")}</h2>
        {report.payments.length === 0 ? <p className="text-sm text-muted">{t("finance.noReceipts")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {report.payments.slice(0, 100).map((p) => (
            <li key={p.id} className="flex justify-between py-2">
              <span>
                {formatInZone(p.paidAt, "dd/MM HH:mm", tz)} · {p.customerName} · {t(`finance.methods.${p.method}`)}
              </span>
              <span>{formatMoney(p.amountCents)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t("finance.expenses")}</h2>
        <ExpenseForm today={today} />
        {report.expenses.length === 0 ? <p className="text-sm text-muted">{t("finance.noExpenses")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {report.expenses.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {br(e.spentOn)} · {e.description}
                {e.category ? ` · ${e.category}` : ""}
              </span>
              <span className="flex items-center gap-3">
                {formatMoney(e.amountCents)}
                <RemoveExpense id={e.id} />
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Commissions({ rows }: { rows: Awaited<ReturnType<typeof commissionReport>> }) {
  const cols = ["professional", "appts", "services", "products", "discount", "commission", "tips", "total"] as const;
  return (
    <Card className="space-y-3 overflow-x-auto" >
      <p className="text-sm text-muted">{t("finance.commissionHint")}</p>
      <table className="w-full min-w-[640px] text-sm" data-testid="commissions">
        <thead>
          <tr className="text-left text-muted">
            {cols.map((c) => (
              <th key={c} className={cx("py-2", c !== "professional" && "text-right")}>
                {t(`finance.cols.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.professionalId}>
              <td className="py-2 font-semibold">{r.name}</td>
              <td className="text-right">{r.appointments}</td>
              <td className="text-right">{formatMoney(r.servicesCents)}</td>
              <td className="text-right">{formatMoney(r.productsCents)}</td>
              <td className="text-right">{formatMoney(r.discountCents)}</td>
              <td className="text-right">{formatMoney(r.commissionCents)}</td>
              <td className="text-right">{formatMoney(r.tipsCents)}</td>
              <td className="text-right font-semibold">{formatMoney(r.totalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
