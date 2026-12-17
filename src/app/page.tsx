import type { Metadata } from "next";
import Link from "next/link";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatMoney } from "@/lib/time";

// Lê variáveis de ambiente em tempo de execução (preço, URL pública).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `${t("brand.name")} · ${t("landing.title")}` },
  description: t("brand.tagline"),
  alternates: { canonical: "/" },
  openGraph: { title: t("landing.title"), description: t("landing.subtitle"), url: "/" },
};

export default function Home() {
  const price = formatMoney(Number(process.env.PLATFORM_PRICE_CENTS || 5990));
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 py-10">
      <header className="flex items-center justify-between">
        <span className="font-serif text-2xl font-semibold text-accent">{t("brand.name")}</span>
        <Link href="/login" className={buttonClass("ghost")}>
          {t("auth.login")}
        </Link>
      </header>
      <section className="mt-16 space-y-6">
        <h1 className="font-serif text-4xl font-semibold leading-tight sm:text-5xl">{t("landing.title")}</h1>
        <p className="text-lg text-muted">{t("landing.subtitle")}</p>
        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="font-serif text-xl">{t("landing.price", { preco: price })}</p>
          <p className="mt-1 text-sm text-muted">{t("landing.trial")}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/cadastro" className={buttonClass("primary")}>
              {t("landing.ctaSignup")}
            </Link>
            <Link href="/login" className={buttonClass("secondary")}>
              {t("landing.ctaLogin")}
            </Link>
          </div>
        </div>
      </section>
      <LegalFooter />
    </main>
  );
}
