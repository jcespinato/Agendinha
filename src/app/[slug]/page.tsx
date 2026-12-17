import type { Metadata } from "next";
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

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  if (data.kind !== "page") return { title: t("public.notFound") };
  const { tenant } = data;
  const description = tenant.about ?? `${t("public.scheduleTitle")} · ${tenant.name}`;
  return {
    title: { absolute: tenant.name },
    description,
    openGraph: {
      title: tenant.name,
      description,
      type: "website",
      images: tenant.coverUrl ? [tenant.coverUrl] : tenant.logoUrl ? [tenant.logoUrl] : [],
    },
  };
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
  const { tenant, services } = data;

  // Agrupa por categoria
  const groups = new Map<string, typeof services>();
  for (const s of services) {
    const key = s.categoryName ?? t("public.services");
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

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
      <header className="mx-auto flex max-w-xl items-center justify-between px-5 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tenant.logoUrl} alt="" className="size-11 rounded-full object-cover" />
          ) : (
            <span aria-hidden className="grid size-11 place-items-center rounded-full bg-accent font-display text-lg text-accent-contrast">
              {tenant.name.charAt(0)}
            </span>
          )}
          <span className="truncate font-semibold">{tenant.name}</span>
        </div>
        <div className="flex items-center gap-2">
        <ThemeToggle />
        <button type="button" className="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium" disabled title={t("common.soon")}>
          {t("public.enter")}
        </button>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-5 px-5 pb-28 pt-6">
        <section>
          <h1 className="font-display text-3xl font-semibold">{t("public.scheduleTitle")}</h1>
          <p className="mt-1 text-sm text-muted">{t("public.step", { n: 1, nome: t("public.steps.date") })}</p>
          <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i === 0 ? "h-1.5 rounded-full bg-accent" : "h-1.5 rounded-full bg-line"} />
            ))}
          </div>
          <p className="mt-3 text-sm text-muted">{t("public.loginNotice")}</p>
        </section>

        <Card className="bg-accent-soft text-sm">{t("public.bookingSoon")}</Card>

        {[...groups.entries()].map(([category, list]) => (
          <section key={category} aria-labelledby={`cat-${category}`}>
            <h2 id={`cat-${category}`} className="mb-3 font-display text-xl font-semibold">
              {category}
            </h2>
            <ul className="space-y-3" data-testid="service-list">
              {list.map((s) => (
                <li key={s.id}>
                  <Card className="flex items-center gap-4 p-4">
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
                      <p className="text-sm text-muted">
                        {formatDuration(s.durationMinutes)} · {formatMoney(s.priceCents)}
                      </p>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {tenant.whatsapp ? (
          <p className="text-center text-sm">
            <a className="font-medium text-accent-ink underline" href={waLink(tenant.whatsapp)} target="_blank" rel="noopener">
              {t("public.whatsappQuestion")}
            </a>
          </p>
        ) : null}
      </main>

      <footer className="border-t border-line bg-surface px-5 py-8 text-center text-sm text-muted">
        <p>
          {t("public.footerCta")}{" "}
          <Link href="/cadastro" className="font-semibold text-accent-ink underline">
            {t("public.footerCtaLink")}
          </Link>
        </p>
      </footer>
    </div>
  );
}
