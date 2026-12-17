import { BulkForm, CouponForm, GalleryUpload, LoyaltyForm, PromoForm, RemoveButton, ReviewToggle } from "@/components/panel/Growth";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { formatMoney } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";
import { listCoupons, listGallery, listPromotions, listReviews, reviewSummary } from "@/server/growth";
import { listCustomersWithStats } from "@/server/repo/customers";

export const metadata = { title: "Crescimento" };

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export default async function GrowthPage() {
  const { tenant } = await requireManagerPanel();
  const [cps, promos, revs, summary, gallery, custs] = [await listCoupons(tenant.id), await listPromotions(tenant.id), await listReviews(tenant.id), await reviewSummary(tenant.id), await listGallery(tenant.id), await listCustomersWithStats(tenant.id, { limit: 500 })];
  const tags = [...new Set(custs.flatMap((c) => c.tags))].sort();
  const days = t("stats.weekdays").split(",");
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.growth")}</h1>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.loyaltyTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.loyaltyHint")}</p>
        <LoyaltyForm goal={tenant.loyaltyGoal} reward={tenant.loyaltyReward ?? ""} />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.promosTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.promosHint")}</p>
        <ul className="divide-y divide-line text-sm" data-testid="promos">
          {promos.filter((p) => p.active).map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2">
              <span>
                {days[p.weekday]} · {hhmm(p.startMinute)}–{hhmm(p.endMinute)} · <strong>−{p.percent}%</strong>
              </span>
              <RemoveButton kind="promo" id={p.id} />
            </li>
          ))}
        </ul>
        <PromoForm />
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

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.bulkTitle")}</h2>
        <p className="text-sm text-muted">{t("growth.bulkHint")}</p>
        <BulkForm tags={tags} />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">
          {t("growth.reviewsPanel")}
          {summary.count ? ` · ★ ${summary.average.toFixed(1).replace(".", ",")} (${summary.count})` : ""}
        </h2>
        {revs.length === 0 ? <p className="text-sm text-muted">{t("growth.noReviews")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {revs.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 py-2">
              <span>
                <span className="text-accent-ink">{"★".repeat(r.rating ?? 0)}</span> {r.customerName}
                {r.hidden ? ` · ${t("growth.hidden")}` : ""}
                {r.comment ? <span className="block text-muted">{r.comment}</span> : null}
              </span>
              <ReviewToggle id={r.id} hidden={r.hidden} />
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("growth.galleryPanel")}</h2>
        <p className="text-sm text-muted">{t("growth.galleryHint")}</p>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {gallery.map((g) => (
            <li key={g.id} className="space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.url} alt={g.caption ?? ""} className="aspect-square w-full rounded-2xl object-cover" />
              <RemoveButton kind="photo" id={g.id} />
            </li>
          ))}
        </ul>
        <GalleryUpload />
      </Card>
    </div>
  );
}
