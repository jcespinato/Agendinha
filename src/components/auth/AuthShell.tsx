import Link from "next/link";
import type { ReactNode } from "react";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { t } from "@/i18n";

export function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-10">
      <Link href="/" className="font-serif text-2xl font-semibold text-accent">
        {t("brand.name")}
      </Link>
      <h1 className="mt-8 font-serif text-3xl font-semibold">{title}</h1>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-6">{children}</div>
      {footer ? <div className="mt-6 text-center text-sm text-muted">{footer}</div> : null}
      <LegalFooter />
    </main>
  );
}
