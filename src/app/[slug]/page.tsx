import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { CSSProperties } from "react";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { accentStyle } from "@/lib/color";
import { waLink } from "@/lib/phone";
import { formatDuration, formatMoney } from "@/lib/time";
import { loadPublicPage } from "@/server/public-page";
import { listProducts } from "@/server/finance";
import { listGallery, listPromotions, listReviews, reviewSummary } from "@/server/growth";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { InstallApp } from "@/components/booking/InstallApp";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  if (data.kind !== "page") return { title: t("public.notFound") };
  const { tenant } = data;
  const description = tenant.about ?? `${t("public.scheduleTitle")} · ${tenant.name}`;
  return {
    title: { absolute: tenant.name },
    manifest: `/${tenant.slug}/manifest.webmanifest`,
    description,
    openGraph: {
      title: tenant.name,
      description,
      type: "website",
      images: tenant.coverUrl ? [tenant.coverUrl] : tenant.logoUrl ? [tenant.logoUrl] : [],
    },
  };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const data = await loadPublicPage((await params).slug);
  return data.kind === "page" ? { themeColor: data.tenant.primaryColor } : {};
}

export default async function PublicBusinessPage({ params }: Props) {
  const { slug } = await params;
  const data = await loadPublicPage(slug);
  if (data.kind === "redirect") permanentRedirect(`/${data.slug}`);
  if (data.kind === "not_found") notFound();
  if (data.kind === "unavailable") {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="font-display text-2xl">{data.tenant.name}</p>
        <p className="mt-2 text-muted">{t("public.unavailable")}</p>
      </main>
    );
  }
  const { tenant, services, professionals, hours } = data;
  const hasShop = (await listProducts(tenant.id, { shopOnly: true })).length > 0;
  const promos = (await listPromotions(tenant.id, { activeOnly: true })).map((p) => ({ weekday: p.weekday, startMinute: p.startMinute, endMinute: p.endMinute, percent: p.percent }));
  const gallery = await listGallery(tenant.id);
  const rating = await reviewSummary(tenant.id);
  const latestReviews = (await listReviews(tenant.id, { publicOnly: true, limit: 6 })).filter((r) => r.comment);

  // Agrupa por categoria
  const groups = new Map<string, typeof services>();
  for (const s of services) {
    const key = s.categoryName ?? t("public.services");
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const address = [tenant.addressLine, tenant.city, tenant.state].filter(Boolean).join(", ");
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: tenant.name,
    description: tenant.about ?? undefined,
    telephone: tenant.phone ?? undefined,
    image: tenant.logoUrl ?? undefined,
    address: tenant.addressLine
      ? {
          "@type": "PostalAddress",
          streetAddress: tenant.addressLine,
          addressLocality: tenant.city ?? undefined,
          addressRegion: tenant.state ?? undefined,
          postalCode: tenant.postalCode ?? undefined,
          addressCountry: "BR",
        }
      : undefined,
  };

  return (
    <div style={accentStyle(tenant.primaryColor) as CSSProperties} className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {tenant.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={tenant.coverUrl} alt="" className="h-40 w-full object-cover sm:h-56" />
      ) : null}
      <header className="mx-auto flex max-w-xl items-center justify-between gap-3 px-5 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tenant.logoUrl} alt="" className="size-12 rounded-full object-cover ring-2 ring-surface" />
          ) : (
            <span aria-hidden className="grid size-12 place-items-center rounded-full bg-accent font-display text-lg text-accent-contrast">
              {tenant.name.charAt(0)}
            </span>
          )}
          <span className="truncate font-display text-lg font-semibold">{tenant.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {hasShop ? (
            <Link href={`/${tenant.slug}/loja`} className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-line bg-surface px-4 text-sm font-medium">
              {t("shop.title")}
            </Link>
          ) : null}
          <Link href={`/${tenant.slug}/meus-horarios`} className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-line bg-surface px-4 text-sm font-medium" data-testid="my-bookings">
            {t("public.myBookings")}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-6 px-5 pb-16 pt-5">
        {tenant.about ? <p className="text-sm text-muted">{tenant.about}</p> : null}

        <section aria-labelledby="agendar">
          <h1 id="agendar" className="mb-3 font-display text-3xl font-semibold">{t("public.scheduleTitle")}</h1>
          <BookingFlow
            slug={tenant.slug}
            businessName={tenant.name}
            timezone={tenant.timezone}
            allowMultiple={tenant.allowMultipleServices}
            services={services.map((s) => ({ id: s.id, name: s.name, description: s.description, photoUrl: s.photoUrl, durationMinutes: s.durationMinutes, priceCents: s.priceCents, categoryName: s.categoryName }))}
            professionals={professionals.map((p) => ({ id: p.id, name: p.name, photoUrl: p.photoUrl, serviceIds: p.serviceIds }))}
            promotions={promos}
          />
        </section>

        {gallery.length ? (
          <section aria-labelledby="galeria" className="space-y-3">
            <h2 id="galeria" className="font-display text-xl font-semibold">{t("growth.galleryTitle")}</h2>
            <ul className="grid grid-cols-3 gap-2" data-testid="gallery">
              {gallery.map((g) => (
                <li key={g.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.url} alt={g.caption ?? ""} loading="lazy" className="aspect-square w-full rounded-2xl object-cover" />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {rating.count ? (
          <section aria-labelledby="avaliacoes" className="space-y-3">
            <h2 id="avaliacoes" className="font-display text-xl font-semibold">
              {t("growth.reviewsTitle")} · ★ {rating.average.toFixed(1).replace(".", ",")} <span className="text-sm font-normal text-muted">({t("growth.reviewsCount", { n: rating.count })})</span>
            </h2>
            <ul className="space-y-2" data-testid="reviews">
              {latestReviews.map((r) => (
                <li key={r.id}>
                  <Card className="space-y-1 p-4 text-sm">
                    <p aria-label={`${r.rating} de 5`} className="text-accent-ink">{"★".repeat(r.rating ?? 0)}{"☆".repeat(5 - (r.rating ?? 0))}</p>
                    <p>{r.comment}</p>
                    <p className="text-xs text-muted">{r.customerName.split(" ")[0]}</p>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="servicos" className="space-y-4">
          <h2 id="servicos" className="font-display text-xl font-semibold">{t("public.pricesTitle")}</h2>
          {[...groups.entries()].map(([category, list]) => (
            <div key={category}>
              <h3 className="mb-2 text-sm font-semibold text-muted">{category}</h3>
              <ul className="space-y-2" data-testid="service-list">
                {list.map((s) => (
                  <li key={s.id}>
                    <Card className="flex items-center gap-4 p-3">
                      {s.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.photoUrl} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
                      ) : (
                        <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-2xl bg-accent-soft font-display text-xl text-accent-ink">
                          {s.name.charAt(0)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.name}</p>
                        {s.description ? <p className="line-clamp-2 text-sm text-muted">{s.description}</p> : null}
                        <p className="text-sm text-muted">
                          {formatDuration(s.durationMinutes)} · {formatMoney(s.priceCents)}
                        </p>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section aria-labelledby="info">
          <Card className="space-y-4 text-sm">
            <h2 id="info" className="font-display text-xl font-semibold">{t("public.infoTitle")}</h2>
            {address ? (
              <p>
                <span className="block font-semibold">{t("public.address")}</span>
                <a className="text-accent-ink underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noopener">
                  {address}
                </a>
              </p>
            ) : null}
            <div>
              <span className="block font-semibold">{t("public.hours")}</span>
              <ul className="mt-1 grid grid-cols-2 gap-x-4">
                {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
                  const h = hours[wd];
                  return (
                    <li key={wd} className="flex justify-between">
                      <span className="text-muted">{WEEK[wd]}</span>
                      <span>{h.start === null || h.end === null ? t("public.closed") : `${hhmm(h.start)}–${hhmm(h.end)}`}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              {tenant.whatsapp ? (
                <a className="inline-flex min-h-11 items-center rounded-full bg-[#25D366] px-4 font-semibold text-[#0b2e17]" href={waLink(tenant.whatsapp)} target="_blank" rel="noopener">
                  {t("public.whatsappQuestion")}
                </a>
              ) : null}
              <InstallApp />
              {tenant.instagram ? (
                <a className="inline-flex min-h-11 items-center rounded-full border border-line px-4 font-medium" href={`https://instagram.com/${tenant.instagram.replace(/^@/, "")}`} target="_blank" rel="noopener">
                  Instagram
                </a>
              ) : null}
            </div>
          </Card>
        </section>
      </main>

      <footer className="border-t border-line bg-surface px-5 py-8 text-center text-sm text-muted">
        <p>
          {t("public.footerCta")}{" "}
          <Link href="/" className="font-semibold text-accent-ink underline">
            {t("public.footerCtaLink")}
          </Link>
        </p>
      </footer>
    </div>
  );
}
