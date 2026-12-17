import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { t } from "@/i18n";

export function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-10">
      <div className="flex items-center justify-between">
        <Link href="/" className="font-display text-2xl font-semibold text-accent-ink">
          {t("brand.name")}
        </Link>
        <ThemeToggle />
      </div>
      <h1 className="mt-8 font-display text-3xl font-semibold">{title}</h1>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-6">{children}</div>
      {footer ? <div className="mt-6 text-center text-sm text-muted">{footer}</div> : null}
    </main>
  );
}
