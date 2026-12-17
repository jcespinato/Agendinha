import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CustomerEditForm } from "@/components/panel/CustomerForms";
import { Badge, Button, Card, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone, waLink } from "@/lib/phone";
import { formatInZone, formatMoney } from "@/lib/time";
import { toggleBlockedAction } from "@/server/actions/customers";
import { requireManagerPanel } from "@/server/context";
import { ChargeButton, ChargesOffToggle } from "@/components/panel/Finance";
import { customerBalance } from "@/server/finance";
import { NO_SHOW_ATTENTION, customerHistory, getCustomer } from "@/server/repo/customers";

export const metadata = { title: "Cliente" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireManagerPanel();
  const id = z.uuid().safeParse((await params).id);
  const c = id.success ? await getCustomer(tenant.id, id.data) : null;
  if (!c) notFound();
  const history = await customerHistory(tenant.id, c.id);
  const done = history.filter((h) => h.status === "completed");
  const noShows = history.filter((h) => h.status === "no_show").length;
  const cancels = history.filter((h) => h.status === "cancelled").length;
  const spent = done.reduce((s, h) => s + h.totalCents, 0);
  const tz = tenant.timezone;
  const balance = await customerBalance(tenant, c.id);
  return (
    <div className="space-y-4">
      <Link href="/app/clientes" className="text-sm text-accent-ink underline">← {t("panel.nav.customers")}</Link>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl font-semibold">{c.name}</h1>
          {noShows >= NO_SHOW_ATTENTION ? <Badge tone="danger">{t("customers.attention")}</Badge> : null}
          {c.blocked ? <Badge tone="warn">{t("customers.blocked")}</Badge> : null}
          {c.tags.map((tag) => <Badge key={tag}>#{tag}</Badge>)}
        </div>
        <p className="flex flex-wrap gap-2">
          <a className={buttonClass("secondary")} href={waLink(c.phone)} target="_blank" rel="noopener">WhatsApp {formatPhone(c.phone)}</a>
          <Link className={buttonClass("primary")} href="/app/agenda">{t("agenda.new")}</Link>
        </p>
        {balance > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 p-3" data-testid="customer-balance">
            <strong className="text-danger">{t("finance.openBalance", { valor: formatMoney(balance) })}</strong>
            <ChargeButton customerId={c.id} />
          </div>
        ) : null}
        <ChargesOffToggle customerId={c.id} off={c.chargesOff} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [t("customers.statVisits"), String(done.length)],
            [t("customers.statSpent"), formatMoney(spent)],
            [t("customers.statNoShows"), String(noShows)],
            [t("customers.statCancels"), String(cancels)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-accent-soft p-3">
              <p className="text-xs text-muted">{l}</p>
              <p className="font-display text-xl font-semibold">{v}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="mb-3 font-display text-lg font-semibold">{t("customers.edit")}</h2>
        <CustomerEditForm c={c} />
        <form action={toggleBlockedAction} className="mt-4 border-t border-line pt-4">
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="blocked" value={c.blocked ? "0" : "1"} />
          <p className="mb-2 text-sm text-muted">{t("customers.blockHint")}</p>
          <Button type="submit" variant={c.blocked ? "secondary" : "danger"}>{c.blocked ? t("customers.unblock") : t("customers.block")}</Button>
        </form>
      </Card>
      <Card>
        <h2 className="mb-3 font-display text-lg font-semibold">{t("customers.history")}</h2>
        {history.length === 0 ? <p className="text-sm text-muted">{t("customers.noHistory")}</p> : null}
        <ul className="divide-y divide-line" data-testid="customer-history">
          {history.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block font-medium">{formatInZone(h.startsAt, "dd/MM/yy HH:mm", tz)} · {h.services.join(" + ")}</span>
                <span className="text-muted">{h.professionalName}{h.cancelReason ? ` · ${h.cancelReason}` : ""}</span>
              </span>
              <span className="shrink-0 text-right">
                <Badge tone={h.status === "completed" ? "ok" : h.status === "no_show" || h.status === "cancelled" ? "danger" : "neutral"}>{t(`status.${h.status}`)}</Badge>
                <span className="block text-muted">{formatMoney(h.totalCents)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
