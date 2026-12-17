import Link from "next/link";
import { ImportForm } from "@/components/panel/CustomerForms";
import { Badge, Card, Input, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { formatInZone, formatMoney } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { listCustomersWithStats } from "@/server/repo/customers";

export const metadata = { title: "Clientes" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string }> }) {
  const { tenant } = await requireManagerPanel();
  const sp = await searchParams;
  const list = await listCustomersWithStats(tenant.id, { q: sp.q, tag: sp.tag, limit: 500 });
  const tags = [...new Set(list.flatMap((c) => c.tags))].sort();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-semibold">{t("panel.nav.customers")} <span className="text-base text-muted">({list.length})</span></h1>
        <a href="/api/v1/customers/export" download className={buttonClass("secondary")}>{t("customers.export")}</a>
      </div>
      <form className="flex gap-2" role="search">
        <Input name="q" defaultValue={sp.q} placeholder={t("agenda.searchHint")} aria-label={t("agenda.searchHint")} />
        <button className={buttonClass("primary")} type="submit">{t("customers.search")}</button>
      </form>
      {tags.length ? (
        <div className="flex flex-wrap gap-2 text-sm">
          {tags.map((tag) => (
            <Link key={tag} href={sp.tag === tag ? "/app/clientes" : `/app/clientes?tag=${encodeURIComponent(tag)}`} className={sp.tag === tag ? "rounded-full bg-accent px-3 py-1 text-accent-contrast" : "rounded-full bg-accent-soft px-3 py-1"}>
              #{tag}
            </Link>
          ))}
        </div>
      ) : null}
      <Card className="p-0">
        <ul className="divide-y divide-line" data-testid="customer-list">
          {list.map((c) => (
            <li key={c.id}>
              <Link href={`/app/clientes/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-accent-soft">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {c.name}
                    {c.attention ? <Badge tone="danger">{t("customers.attention")}</Badge> : null}
                    {c.blocked ? <Badge tone="warn">{t("customers.blocked")}</Badge> : null}
                  </span>
                  <span className="block text-sm text-muted">{formatPhone(c.phone)}{c.lastVisit ? ` · ${t("customers.last")} ${formatInZone(c.lastVisit, "dd/MM/yy", tenant.timezone)}` : ""}</span>
                </span>
                <span className="shrink-0 text-right text-sm">
                  <span className="block font-semibold">{formatMoney(c.spentCents)}</span>
                  <span className="text-muted">{t("customers.visits", { n: c.visits })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">{t("customers.import")}</h2>
        <ImportForm />
      </Card>
    </div>
  );
}
