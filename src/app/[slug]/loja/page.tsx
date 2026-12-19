import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { pageBackground, pageStyle } from "@/lib/color";
import { waLink } from "@/lib/phone";
import { formatMoney } from "@/lib/time";
import { listProducts } from "@/server/finance";
import { loadPublicPage } from "@/server/public-page";

export const metadata: Metadata = { title: "Loja" };

/** Vitrine simples (RF-38): o cliente escolhe e reserva pelo WhatsApp; paga na retirada. */
export default async function ShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await loadPublicPage((await params).slug);
  if (data.kind !== "page") notFound();
  const { tenant } = data;
  const list = await listProducts(tenant.id, { shopOnly: true });
  const phone = tenant.whatsapp ?? tenant.phone;
  return (
    <div style={pageStyle(tenant) as CSSProperties} className={`min-h-dvh ${pageBackground(tenant)}`}>
      <header className="mx-auto flex max-w-xl items-center justify-between px-5 pt-5">
        <Link href={`/${tenant.slug}`} className="font-display text-lg font-semibold">
          {tenant.name}
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-5 pb-16 pt-6">
        <h1 className="font-display text-3xl font-semibold">{t("shop.title")}</h1>
        <p className="text-sm text-muted">{t("shop.hint")}</p>
        {list.length === 0 ? <Card>{t("shop.empty")}</Card> : null}
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="shop">
          {list.map((p) => (
            <li key={p.id}>
              <Card className="flex h-full flex-col gap-2">
                {p.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.photoUrl} alt="" className="aspect-square w-full rounded-2xl object-cover" />
                ) : null}
                <p className="font-semibold">{p.name}</p>
                {p.description ? <p className="text-sm text-muted">{p.description}</p> : null}
                <p className="mt-auto font-display text-lg">{formatMoney(p.priceCents)}</p>
                {p.stock < 1 ? (
                  <span className="text-sm text-muted">{t("shop.out")}</span>
                ) : phone ? (
                  <a
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast"
                    href={waLink(phone, t("shop.message", { negocio: tenant.name, produto: p.name, preco: formatMoney(p.priceCents) }))}
                    target="_blank"
                    rel="noopener"
                  >
                    {t("shop.want")}
                  </a>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
        <Link href={`/${tenant.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm">
          {t("shop.back")}
        </Link>
      </main>
    </div>
  );
}
