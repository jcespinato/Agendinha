import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { MyBookings } from "@/components/booking/MyBookings";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { t } from "@/i18n";
import { pageBackground, pageStyle } from "@/lib/color";
import { loadPublicPage } from "@/server/public-page";

export const metadata: Metadata = { title: "Meus horários", robots: { index: false } };

export default async function MyBookingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await loadPublicPage((await params).slug);
  if (data.kind !== "page") notFound();
  const { tenant } = data;
  return (
    <div style={pageStyle(tenant) as CSSProperties} className={`min-h-dvh ${pageBackground(tenant)}`}>
      <header className="mx-auto flex max-w-xl items-center justify-between px-5 pt-5">
        <Link href={`/${tenant.slug}`} className="font-display text-lg font-semibold">{tenant.name}</Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-5 pb-16 pt-6">
        <h1 className="font-display text-3xl font-semibold">{t("manage.myTitle")}</h1>
        <MyBookings slug={tenant.slug} timezone={tenant.timezone} />
        <Link href={`/${tenant.slug}`} className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast">
          {t("booking.bookAnother")}
        </Link>
      </main>
    </div>
  );
}
