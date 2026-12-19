import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { PoweredBy } from "@/components/brand/CompanyFooter";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { t } from "@/i18n";

export function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="bg-grid mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-10">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label={t("brand.name")}>
          <BrandMark />
        </Link>
        <ThemeToggle />
      </div>
      <h1 className="mt-8 font-display text-3xl font-semibold">{title}</h1>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-6">{children}</div>
      {footer ? <div className="mt-6 text-center text-sm text-muted">{footer}</div> : null}
      <div className="mt-auto pt-10 text-center">
        <PoweredBy />
      </div>
    </main>
  );
}
