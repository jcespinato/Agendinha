import Link from "next/link";
import type { ReactNode } from "react";
import { DOCUMENTOS_LEGAIS, empresaPendente } from "@/config/empresa";
import { t } from "@/i18n";
import { LegalFooter } from "./LegalFooter";

/** Moldura das páginas legais, no mesmo visual das telas de login e cadastro. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 py-10">
      <Link href="/" className="font-serif text-2xl font-semibold text-accent">
        {t("brand.name")}
      </Link>
      <h1 className="mt-8 font-serif text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{t("legal.updatedAt", { data: DOCUMENTOS_LEGAIS.atualizadoEm })}</p>
      {empresaPendente() ? (
        <p role="note" className="mt-4 rounded-2xl border border-line bg-accent-soft p-4 text-sm">
          {t("legal.draft")}
        </p>
      ) : null}
      <article
        className={[
          "mt-6 rounded-3xl border border-line bg-surface p-6 leading-relaxed",
          "[&_h2]:mt-8 [&_h2]:scroll-mt-6 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_h2:first-child]:mt-0",
          "[&_h3]:mt-5 [&_h3]:font-semibold",
          "[&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5",
          "[&_a]:font-medium [&_a]:text-accent [&_a]:underline",
          "[&_table]:mt-3 [&_table]:w-full [&_table]:text-left [&_table]:text-sm",
          "[&_th]:border-b [&_th]:border-line [&_th]:py-2 [&_th]:pr-3 [&_th]:font-semibold",
          "[&_td]:border-b [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top",
        ].join(" ")}
      >
        {children}
      </article>
      <LegalFooter />
    </main>
  );
}

/** Mostra o valor da empresa; enquanto for [PREENCHER], destaca para revisão. */
export function Dado({ children }: { children: string }) {
  return children.startsWith("[PREENCHER") ? <mark className="rounded bg-amber-100 px-1 text-amber-900">{children}</mark> : <>{children}</>;
}
