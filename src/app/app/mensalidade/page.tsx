import Link from "next/link";
import { Badge, Card, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { contactUrl } from "@/lib/site";
import { formatInZone, formatMoney } from "@/lib/time";
import { payNowAction } from "@/server/actions/billing";
import { ensureSubscription, listInvoices } from "@/server/billing";
import { requirePanel } from "@/server/context";
import { planOf } from "@/server/plan";

export const metadata = { title: "Mensalidade" };

/** Fora do grupo (painel) para abrir mesmo com a conta bloqueada. */
export default async function BillingPage() {
  const { tenant, role } = await requirePanel();
  const sub = await ensureSubscription(tenant);
  const list = await listInvoices(tenant.id);
  const open = list.find((i) => i.status === "open");
  const tz = tenant.timezone;
  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-8">
      <Link href="/app" className="text-sm text-accent-ink underline">
        ← {tenant.name}
      </Link>
      <h1 className="font-display text-3xl font-semibold">{t("billing.title")}</h1>
      <Card className="space-y-2">
        <p data-testid="current-plan">{t("billing.plan", { plano: t(`plans.name.${planOf(tenant)}`), valor: formatMoney(sub.priceCents) })}</p>
        <p className="text-sm text-muted">{tenant.status === "trial" ? t("billing.trialUntil", { data: formatInZone(sub.currentPeriodEnd, "dd/MM/yyyy", tz) }) : t("billing.paidUntil", { data: formatInZone(sub.currentPeriodEnd, "dd/MM/yyyy", tz) })}</p>
        <Badge tone={tenant.status === "active" ? "ok" : tenant.status === "suspended" ? "danger" : "warn"}>{t(`tenantStatus.${tenant.status}`)}</Badge>
        <p className="pt-2 text-sm text-muted">{t("plans.annual")}</p>
        <div className="flex flex-wrap gap-2">
          <a href={contactUrl(t("plans.annualMessage"))} className={buttonClass("secondary")} target="_blank" rel="noopener">
            {t("plans.annualCta")}
          </a>
          {planOf(tenant) === "essencial" ? (
            <a href={contactUrl(t("plans.upgradeMessage", { negocio: tenant.name }))} className={buttonClass("primary")} target="_blank" rel="noopener">
              {t("plans.upgradeCta")}
            </a>
          ) : null}
        </div>
      </Card>
      {open ? (
        <Card className="space-y-3 border-accent" data-testid="open-invoice">
          <h2 className="font-display text-xl font-semibold">{t("billing.howToPay")}</h2>
          <p className="text-2xl font-semibold">{formatMoney(open.amountCents)}</p>
          <p className="text-sm text-muted">{t("billing.due", { data: br(open.dueDate) })}</p>
          {open.note ? <p className="rounded-2xl bg-accent-soft p-3 text-sm">{open.note}</p> : null}
          <div className="flex flex-wrap gap-2">
            {open.paymentUrl ? (
              <a href={open.paymentUrl} className={buttonClass("primary")} target="_blank" rel="noopener">
                {t("billing.pay")}
              </a>
            ) : null}
            <a href={contactUrl(`Olá! Quero pagar a mensalidade da Mozzagenda (${tenant.name}).`)} className={buttonClass("secondary")} target="_blank" rel="noopener">
              {t("billing.talk")}
            </a>
          </div>
        </Card>
      ) : role === "owner" ? (
        <form action={payNowAction}>
          <input type="hidden" name="tenantId" value={tenant.id} />
          <button className={buttonClass("primary")}>{t("billing.payNow")}</button>
        </form>
      ) : (
        <p className="text-sm text-muted">{t("billing.ownerOnly")}</p>
      )}
      <Card className="space-y-2">
        <h2 className="font-semibold">{t("billing.invoices")}</h2>
        {list.length === 0 ? <p className="text-sm text-muted">{t("billing.none")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {list.map((i) => (
            <li key={i.id} className="flex items-center justify-between py-2">
              <span>
                {br(i.dueDate)} · {formatMoney(i.amountCents)}
              </span>
              <Badge tone={i.status === "paid" ? "ok" : i.status === "open" ? "warn" : "neutral"}>{t(`billing.status.${i.status as "open"}`)}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
