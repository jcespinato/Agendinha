import type { Metadata } from "next";
import { PLANS } from "@/lib/plans";
import { planPrices } from "@/server/plan";
import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { CompanyFooter } from "@/components/brand/CompanyFooter";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { buttonClass } from "@/components/ui";
import { messages, t } from "@/i18n";
import { contactUrl } from "@/lib/site";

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
  const prices = planPrices();
  const contact = contactUrl();
  return (
    <div className="overflow-x-clip">
      <header className="sticky top-0 z-10 border-b border-line bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <BrandMark />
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
        <section className="bg-grid">
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-12 md:grid-cols-[1.1fr_0.9fr] md:pt-24">
            <div>
              <p className="eyebrow">{L.eyebrow}</p>
              <h1 className="mt-5 font-display text-[clamp(2.5rem,5.6vw,4.25rem)] font-semibold leading-[1.02]">
                {L.titleA}{" "}
                <span className="block text-accent-ink">{L.titleB}</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-muted">{L.subtitle}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={contact} target="_blank" rel="noopener" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-foreground px-7 font-semibold text-background transition hover:opacity-90">
                  {L.ctaPrimary} <span aria-hidden>↗</span>
                </a>
                <a href="#como-funciona" className="inline-flex min-h-12 items-center justify-center rounded-full border border-line px-7 font-semibold transition hover:bg-accent-soft">
                  {L.ctaSecondary}
                </a>
              </div>
              <p className="mt-5 font-mono text-xs uppercase tracking-[0.14em] text-muted">{L.trustLine}</p>
            </div>
            <PhoneMock />
          </div>
        </section>

        <div className="overflow-hidden border-y border-line py-5 select-none" aria-hidden="true">
          <div className="marquee">
            {[0, 1].map((copy) => (
              <span key={copy} className="flex shrink-0 items-center font-display text-[clamp(1.5rem,3.6vw,2.5rem)] font-semibold text-muted">
                {L.marquee.map((w) => (
                  <span key={w} className="flex items-center">
                    <span className="px-7">{w}</span>
                    <span className="size-1.5 rounded-full bg-accent" />
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>

        <section id="como-funciona" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <p className="eyebrow">{L.howEyebrow}</p>
            <h2 className="mt-4 font-display text-[clamp(2rem,4.5vw,2.8rem)] font-semibold">{L.howTitle}</h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-6">
              {L.how.map(([title, text], i) => (
                <li key={title} className="relative pl-8 md:pl-0 md:pt-10">
                  {/* Linha do tempo: vertical no celular, horizontal no computador */}
                  <span aria-hidden className="absolute top-0 left-[5px] h-full w-px bg-line md:top-[5px] md:left-0 md:h-px md:w-full" />
                  <span aria-hidden className="absolute top-0 left-0 size-[11px] rounded-full border border-line bg-background md:top-0">
                    <span className="m-auto mt-[3px] block size-[3px] rounded-full bg-accent" />
                  </span>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">{t("landing.stepLabel", { n: String(i + 1).padStart(2, "0") })}</p>
                  <h3 className="mt-2 font-display text-xl font-semibold">{title}</h3>
                  <p className="mt-2 text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="recursos" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-20">
          <p className="eyebrow">{L.featuresEyebrow}</p>
          <h2 className="mt-4 font-display text-[clamp(2rem,4.5vw,2.8rem)] font-semibold">{L.featuresTitle}</h2>
          <ul className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {L.features.map(([title, text], i) => (
              <li key={title} className="bg-background p-7 transition hover:bg-surface">
                <p className="font-mono text-xs text-accent-ink">{String(i + 1).padStart(2, "0")}</p>
                <h3 className="mt-6 font-display text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="preco" className="scroll-mt-20 bg-[#14151c] text-white">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <p className="eyebrow !text-white/60">{L.priceEyebrow}</p>
            <h2 className="mt-4 font-display text-[clamp(2rem,4.5vw,2.8rem)] font-semibold">{L.priceTitle}</h2>
            <p className="mt-3 text-white/70">{L.priceNote}</p>
            <div className="mt-8 grid gap-5 md:grid-cols-2" data-testid="plans">
              {PLANS.map((plan) => {
                const pro = plan === "profissional";
                const items: readonly string[] = messages.plans[`${plan}Items`];
                return (
                  <div key={plan} className={`relative flex flex-col rounded-3xl border p-6 ${pro ? "border-[#2f80ff] bg-[#1a2238]" : "border-white/10 bg-[#1c1d26]"}`}>
                    {pro ? <span className="absolute -top-3 right-6 rounded-full bg-[#2f80ff] px-3 py-1 text-xs font-semibold">{t("plans.popular")}</span> : null}
                    <h3 className="font-display text-2xl font-semibold">{t(`plans.name.${plan}`)}</h3>
                    <p className="mt-1 text-sm text-white/70">{t(`plans.${plan}Tagline`)}</p>
                    <p className="mt-4 font-display text-4xl font-bold text-[#2f80ff]">{t("landing.priceValue", { preco: prices[plan] })}</p>
                    <ul className="mt-5 flex-1 space-y-3">
                      {items.map((item) => (
                        <li key={item} className="flex gap-3">
                          <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 text-[#2f80ff]" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          {item}
                        </li>
                      ))}
                    </ul>
                    <a href={contactUrl(`Olá! Quero o plano ${t(`plans.name.${plan}`)} da Mozzagenda.`)} target="_blank" rel="noopener" className={`mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full px-6 font-semibold hover:brightness-110 ${pro ? "bg-[#2971e0] text-white" : "bg-white text-[#14151c]"}`}>
                      {L.priceCta}
                    </a>
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-center text-white/80">{t("plans.annual")}</p>
            <p className="mt-2 text-center text-sm text-white/60">{L.trustLine}</p>
          </div>
        </section>

        <section id="duvidas" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
          <p className="eyebrow">{L.faqEyebrow}</p>
          <h2 className="mt-4 font-display text-[clamp(2rem,4.5vw,2.8rem)] font-semibold">{L.faqTitle}</h2>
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
          <div className="relative overflow-hidden rounded-[2rem] bg-accent px-6 py-14 text-center text-accent-contrast">
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,#000,transparent_70%)]" />
            <h2 className="font-display text-[clamp(1.8rem,4vw,2.6rem)] font-bold leading-tight">{L.finalTitle}</h2>
            <a href={contact} target="_blank" rel="noopener" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-white px-7 font-semibold text-[#14151c]">
              {L.finalCta}
            </a>
          </div>
        </section>
      </main>

      <CompanyFooter />

      <a
        href={contact}
        target="_blank"
        rel="noopener"
        aria-label={L.whatsappFloat}
        className="fixed right-4 bottom-4 z-20 grid size-14 place-items-center rounded-full border border-line bg-surface text-foreground shadow-lg transition hover:scale-105"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="currentColor">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3c.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" />
        </svg>
      </a>
    </div>
  );
}
