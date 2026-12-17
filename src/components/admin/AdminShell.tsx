import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { logoutAction } from "@/server/actions/auth";

export function AdminShell({ title, back, children }: { title: string; back?: boolean; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {back ? (
            <Link href="/admin" className="text-sm text-accent-ink underline">
              ← {t("adminBiz.backToList")}
            </Link>
          ) : null}
          <h1 className="font-display text-3xl font-semibold">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <form action={logoutAction}>
            <button className={buttonClass("ghost")}>{t("auth.logout")}</button>
          </form>
        </div>
      </header>
      {children}
    </main>
  );
}
