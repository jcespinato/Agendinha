import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { CSSProperties } from "react";
import { ShopBubble } from "@/components/shop/ShopBubble";
import { t } from "@/i18n";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { pageBackground, pageStyle } from "@/lib/color";
import { waLink } from "@/lib/phone";
import { daysLabel, hoursLabel, weekLines } from "@/lib/hours-summary";
import { loadPublicPage } from "@/server/public-page";
import { listProducts } from "@/server/finance";
import { PoweredBy } from "@/components/brand/CompanyFooter";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { InstallApp } from "@/components/booking/InstallApp";
import { CustomerGate } from "@/components/booking/CustomerGate";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  if (data.kind !== "page") return { title: t("public.notFound") };
  const { tenant } = data;
  const description = tenant.about ?? `${t("public.scheduleTitle")} · ${tenant.name}`;
  // A prévia muda de endereço quando a foto ou a capa mudam, para o WhatsApp buscar a nova.
  const v = encodeURIComponent(`${tenant.logoUrl?.split("/").pop() ?? ""}${tenant.coverUrl?.split("/").pop() ?? ""}`.slice(0, 80));
  return {
    metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
    title: { absolute: tenant.name },
    manifest: `/${tenant.slug}/manifest.webmanifest`,
    icons: { apple: `/${tenant.slug}/icone/180` },
    appleWebApp: { capable: true, title: tenant.name, statusBarStyle: "default" },
    description,
    openGraph: {
      title: tenant.name,
      description,
      type: "website",
      url: `/${tenant.slug}`,
      siteName: tenant.name,
      locale: "pt_BR",
      images: [{ url: `/${tenant.slug}/previa.jpg${v ? `?v=${v}` : ""}`, width: 1200, height: 630, alt: tenant.name }],
    },
    twitter: { card: "summary_large_image" },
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
  const { tenant, services, professionals, hours, proHours } = data;
  const shopItems = (await listProducts(tenant.id, { shopOnly: true })).map((p) => ({ id: p.id, name: p.name, description: p.description, photoUrl: p.photoUrl, priceCents: p.priceCents, stock: p.stock }));
  const address = [tenant.addressLine, tenant.city, tenant.state].filter(Boolean).join(", ");
  const hoursText = hoursLabel(hours);
  const daysText = daysLabel(hours);
  // Com capa, a capa vai no topo e a foto redonda é a logo; sem capa, a foto pode ser qualquer uma das duas.
  const cover = tenant.coverUrl;
  const photo = cover ? tenant.logoUrl : (tenant.logoUrl ?? tenant.coverUrl);
  const insta = tenant.instagram?.replace(/^@/, "") ?? null;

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

  const topBar = (
    <header className="sticky top-0 z-10 border-b border-line bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="size-10 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent font-display text-accent-contrast">
              {tenant.name.charAt(0)}
            </span>
          )}
          <span className="truncate text-sm font-semibold uppercase tracking-[0.2em]">{tenant.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href={`/${tenant.slug}/meus-horarios`} className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-line bg-surface px-4 text-sm font-medium" data-testid="my-bookings">
            {t("public.myBookings")}
          </Link>
        </div>
      </div>
    </header>
  );

  const hero = (
    <section className="mx-auto max-w-xl px-5 pb-10 pt-10 text-center" data-testid="business-hero">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="-mt-4 mb-[-4.5rem] h-44 w-full rounded-3xl object-cover sm:h-56" data-testid="business-cover" />
      ) : null}
      <div className="relative mx-auto w-fit">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={tenant.name} className={`${cover ? "size-32 ring-background" : "size-40 ring-surface sm:size-48"} rounded-full object-cover ring-4`} />
        ) : (
          <span aria-hidden className={`${cover ? "size-32 ring-background" : "size-40 ring-surface"} grid place-items-center rounded-full bg-accent font-display text-6xl text-accent-contrast ring-4`}>
            {tenant.name.charAt(0)}
          </span>
        )}
        <span className="absolute -bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-medium shadow-sm">
          <span aria-hidden className="size-2 rounded-full bg-ok" />
          {t("public.open")}
        </span>
      </div>
      <h1 className="mt-8 font-display text-4xl font-semibold">{tenant.name}</h1>
      {tenant.about ? <p className="mx-auto mt-3 max-w-md text-muted">{tenant.about}</p> : null}
      {hoursText || daysText ? (
        <dl className="mt-6 grid grid-cols-2 divide-x divide-line border-y border-line py-4 text-sm">
          <div className="px-2">
            <dt className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">{t("public.hoursShort")}</dt>
            <dd className="mt-1 font-medium">
              {hoursText
                ? hoursText.split(" e ").map((part, i) => (
                    <span key={part} className="whitespace-nowrap">
                      {i ? " e " : ""}
                      {part}
                    </span>
                  ))
                : t("public.closed")}
            </dd>
          </div>
          <div className="px-2">
            <dt className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">{t("public.daysShort")}</dt>
            <dd className="mt-1 font-medium">{daysText ?? t("public.closed")}</dd>
          </div>
        </dl>
      ) : null}
      {address || insta ? (
        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted">
          {address ? (
            <a className="inline-flex items-center gap-1.5 hover:text-foreground" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noopener" data-testid="business-address">
              <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
              {address}
            </a>
          ) : null}
          {insta ? (
            <a className="inline-flex items-center gap-1.5 hover:text-foreground" href={`https://instagram.com/${insta}`} target="_blank" rel="noopener" data-testid="business-instagram">
              <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" /></svg>
              @{insta}
            </a>
          ) : null}
        </p>
      ) : null}
    </section>
  );

  return (
    <div style={pageStyle(tenant) as CSSProperties} className={`min-h-dvh ${pageBackground(tenant)}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <CustomerGate
        slug={tenant.slug}
        header={
          <>
            {topBar}
            {hero}
          </>
        }
      >
        {topBar}
        {hero}
        <main className="rounded-t-[2.5rem] border-t border-line bg-surface">
          <div className="mx-auto max-w-xl space-y-10 px-5 pb-16 pt-10">
            <section aria-labelledby="agendar">
              <h2 id="agendar" className="mb-3 font-display text-3xl font-semibold">{t("public.scheduleTitle")}</h2>
              <BookingFlow
                slug={tenant.slug}
                businessName={tenant.name}
                businessWhatsapp={tenant.whatsapp ?? tenant.phone}
                timezone={tenant.timezone}
                allowMultiple={tenant.allowMultipleServices}
                services={services.map((s) => ({ id: s.id, name: s.name, description: s.description, photoUrl: s.photoUrl, durationMinutes: s.durationMinutes, priceCents: s.priceCents, categoryName: s.categoryName }))}
                professionals={professionals.map((p) => ({ id: p.id, name: p.name, photoUrl: p.photoUrl, serviceIds: p.serviceIds, hours: weekLines(proHours[p.id] ?? []) }))}
              />
            </section>
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
              {tenant.whatsapp ? (
                <a className="inline-flex min-h-11 items-center rounded-full px-4 font-semibold" href={waLink(tenant.whatsapp)} target="_blank" rel="noopener">
                  {t("public.whatsappQuestion")}
                </a>
              ) : null}
            </div>
            <InstallApp name={tenant.name} iconUrl={`/${tenant.slug}/icone/192`} storageKey={`install-later:${tenant.slug}`} hint={t("install.hintClient")} />
          </div>
        </main>
        <ShopBubble items={shopItems} phone={tenant.whatsapp ?? tenant.phone} businessName={tenant.name} />
        <footer className="border-t border-line px-5 py-8 text-center text-sm text-muted">
          <p>
            {t("public.footerCta")}{" "}
            <Link href="/" className="font-semibold text-accent-ink underline">
              {t("public.footerCtaLink")}
            </Link>
          </p>
          <PoweredBy className="mt-3" />
        </footer>
      </CustomerGate>
    </div>
  );
}
