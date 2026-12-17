import { BulkForm, CouponForm, RemoveButton } from "@/components/panel/Growth";
import Link from "next/link";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { formatInZone, formatMoney } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { listCoupons } from "@/server/growth";
import { listCustomersWithStats } from "@/server/repo/customers";

export const metadata = { title: "Crescimento" };

export default async function GrowthPage() {
  const { tenant } = await requireManagerPanel();
  const cps = await listCoupons(tenant.id);
  const custs = await listCustomersWithStats(tenant.id, { limit: 500 });
  const tags = [...new Set(custs.flatMap((c) => c.tags))].sort();
  const ranked = [...custs].sort((a, b) => b.bookings - a.bookings || b.spentCents - a.spentCents);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.growth")}</h1>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.customersTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.customersHint")}</p>
        {ranked.length === 0 ? (
          <p className="text-sm text-muted">{t("growth.noCustomers")}</p>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm" data-testid="growth-customers">
              <thead className="text-left text-muted">
                <tr>
                  <th className="px-2 py-2 font-medium">{t("growth.colCustomer")}</th>
                  <th className="px-2 py-2 font-medium">{t("growth.colWhatsapp")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("growth.colTimes")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("growth.colSpent")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("growth.colLast")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ranked.map((c) => (
                  <tr key={c.id}>
                    <td className="px-2 py-2">
                      <Link href={`/app/clientes/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-muted">{formatPhone(c.phone)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{c.bookings}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatMoney(c.spentCents)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right text-muted">{c.lastVisit ? formatInZone(c.lastVisit, "dd/MM/yyyy", tenant.timezone) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.bulkTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.bulkHint")}</p>
        <BulkForm tags={tags} />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.couponsTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.couponsHint")}</p>
        <ul className="divide-y divide-line text-sm" data-testid="coupons">
          {cps.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <span>
                <strong>{c.code}</strong> · {c.percent ? `${c.percent}%` : formatMoney(c.amountCents ?? 0)} · {t("growth.uses", { n: c.uses })}
                {c.maxUses ? `/${c.maxUses}` : ""}
                {c.validUntil ? ` · ${c.validUntil.split("-").reverse().join("/")}` : ""}
              </span>
              <RemoveButton kind="coupon" id={c.id} />
            </li>
          ))}
        </ul>
        <CouponForm />
      </Card>
    </div>
  );
}
