import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { CompanyFooter } from "@/components/brand/CompanyFooter";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { t } from "@/i18n";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 pt-5">
        <Link href="/" aria-label={t("brand.name")}>
          <BrandMark />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-5 pb-16 pt-6 text-sm leading-relaxed [&_h2]:pt-3 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="text-muted">Versão de dezembro de 2026.</p>
        {children}
      </main>
      <CompanyFooter />
    </div>
  );
}
