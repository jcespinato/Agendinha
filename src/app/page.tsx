import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { buttonClass } from "@/components/ui";
import { messages, t } from "@/i18n";
import { contactUrl } from "@/lib/site";
import { formatMoney } from "@/lib/time";

// Lê variáveis de ambiente em tempo de execução (preço, contato).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `${t("brand.name")} · ${t("landing.title")}` },
  description: t("landing.subtitle"),
  openGraph: { title: t("landing.title"), description: t("landing.subtitle"), type: "website" },
};

const L = messages.landing;

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 text-accent-ink" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Celular desenhado em HTML mostrando o passo de serviços e o aviso no WhatsApp. */
function PhoneMock() {
  return (
    <div className="relative mx-auto w-full max-w-[320px]" aria-hidden>
      <div className="rounded-[2.6rem] border-[10px] border-[#0b0c10] bg-[#f5f6fa] p-4 shadow-2xl shadow-brand/20 dark:bg-[#1c1d26]">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-full bg-[#1f4e5f] font-display text-white">B</span>
          <span className="text-sm font-semibold text-[#14151c] dark:text-white">{L.mockBusiness}</span>
        </div>
        <p className="mt-4 font-display text-xl font-bold text-[#14151c] dark:text-white">{t("public.scheduleTitle")}</p>
        <p className="text-xs text-[#5d6070] dark:text-white/65">{L.mockStep}</p>
        <div className="mt-2 grid grid-cols-4 gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`h-1 rounded-full ${i < 2 ? "bg-[#1f4e5f]" : "bg-black/10 dark:bg-white/15"}`} />
          ))}
        </div>
        <ul className="mt-4 space-y-2">
          {L.mockServices.map(([name, meta], i) => (
            <li
              key={name}
              className={`flex items-center gap-3 rounded-2xl border bg-white p-3 dark:bg-[#14151c] ${i === 1 ? "border-[#1f4e5f] ring-2 ring-[#1f4e5f]/30" : "border-black/10 dark:border-white/10"}`}
            >
              <span className="grid size-9 place-items-center rounded-xl bg-[#1f4e5f]/10 font-display text-[#1f4e5f] dark:text-[#7fb6c9]">
                {name.charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#14151c] dark:text-white">{name}</span>
                <span className="text-xs text-[#5d6070] dark:text-white/65">{meta}</span>
              </span>
              <span className={`size-4 rounded-full border-2 ${i === 1 ? "border-[#1f4e5f] bg-[#1f4e5f]" : "border-black/20 dark:border-white/25"}`} />
            </li>
          ))}
        </ul>
        <span className="mt-4 block rounded-full bg-[#1f4e5f] py-3 text-center text-sm font-semibold text-white">{L.mockConfirm}</span>
      </div>
      <div className="absolute -bottom-6 -left-2 right-6 rounded-2xl bg-[#25d366] p-3 text-sm font-medium text-[#0b2a16] shadow-xl sm:-left-10">
        {L.mockNotice}
      </div>
    </div>
  );
}

export default function Home() {
  const price = formatMoney(Number(process.env.PLATFORM_PRICE_CENTS ?? 5990));
  const contact = contactUrl();
  return (
    <div className="overflow-x-clip">
      <header className="sticky top-0 z-10 border-b border-line bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <span className="font-display text-2xl font-bold text-accent-ink">{t("brand.name")}</span>
          <nav className="hidden gap-6 text-sm font-medium md:flex" aria-label="Seções">
            <a href="#como-funciona">{L.navHow}</a>
            <a href="#recursos">{L.navFeatures}</a>
            <a href="#preco">{L.navPrice}</a>
            <a href="#duvidas">{L.navFaq}</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className={buttonClass("ghost")}>
              {t("auth.login")}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-12 md:grid-cols-[1.1fr_0.9fr] md:pt-20">
          <div>
            <p className="text-sm font-semibold text-accent-ink">{L.eyebrow}</p>
            <h1 className="mt-3 font-display text-[clamp(2.3rem,6vw,3.6rem)] font-bold leading-[1.05]">{L.title}</h1>
            <p className="mt-5 max-w-xl text-lg text-muted">{L.subtitle}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={contact} target="_blank" rel="noopener" className={buttonClass("primary", "px-7 text-base")}>
                {L.ctaPrimary}
              </a>
              <a href="#como-funciona" className={buttonClass("secondary", "px-7 text-base")}>
                {L.ctaSecondary}
              </a>
            </div>
            <p className="mt-4 text-sm text-muted">{L.trustLine}</p>
          </div>
          <PhoneMock />
        </section>

        <section id="como-funciona" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="font-display text-3xl font-bold">{L.howTitle}</h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {L.how.map(([title, text], i) => (
                <li key={title} className="rounded-3xl border border-line p-6">
                  <span className="grid size-10 place-items-center rounded-full bg-accent font-display text-lg font-bold text-accent-contrast">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-display text-xl font-semibold">{title}</h3>
                  <p className="mt-2 text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="recursos" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
          <h2 className="font-display text-3xl font-bold">{L.featuresTitle}</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {L.features.map(([title, text]) => (
              <li key={title} className="rounded-3xl border border-line bg-surface p-6">
                <h3 className="font-display text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="preco" className="scroll-mt-20 bg-[#14151c] text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2">
            <div>
              <h2 className="font-display text-3xl font-bold">{L.priceTitle}</h2>
              <p className="mt-4 font-display text-5xl font-bold text-[#2f80ff]">{t("landing.priceValue", { preco: price })}</p>
              <p className="mt-3 text-white/70">{L.priceNote}</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-[#1c1d26] p-6">
              <ul className="space-y-3">
                {L.priceItems.map((item) => (
                  <li key={item} className="flex gap-3">
                    <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 text-[#2f80ff]" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
              <a href={contact} target="_blank" rel="noopener" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#2971e0] px-6 font-semibold text-white hover:brightness-110">
                {L.priceCta}
              </a>
              <p className="mt-3 text-center text-sm text-white/60">{L.trustLine}</p>
            </div>
          </div>
        </section>

        <section id="duvidas" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
          <h2 className="font-display text-3xl font-bold">{L.faqTitle}</h2>
          <div className="mt-6 divide-y divide-line rounded-3xl border border-line bg-surface">
            {L.faq.map(([q, a]) => (
              <details key={q} className="group px-5">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
                  {q}
                  <span aria-hidden className="text-xl text-accent-ink transition group-open:rotate-45">+</span>
                </summary>
                <p className="flex gap-2 pb-5 text-muted">
                  <Check />
                  {a}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="rounded-[2rem] bg-accent px-6 py-12 text-center text-accent-contrast">
            <h2 className="font-display text-[clamp(1.8rem,4vw,2.6rem)] font-bold leading-tight">{L.finalTitle}</h2>
            <a href={contact} target="_blank" rel="noopener" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-white px-7 font-semibold text-[#14151c]">
              {L.finalCta}
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-8 text-center text-sm text-muted">
        <a href="https://mozzatech.com.br" target="_blank" rel="noopener" className="underline">
          {L.madeBy}
        </a>
        <span className="mx-2">·</span>
        <Link href="/termos" className="underline">{t("legal.terms")}</Link>
        <span className="mx-2">·</span>
        <Link href="/privacidade" className="underline">{t("legal.privacy")}</Link>
      </footer>
    </div>
  );
}
