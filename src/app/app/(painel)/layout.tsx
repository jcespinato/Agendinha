import Link from "next/link";
import type { ReactNode } from "react";
import { PanelNav } from "@/components/panel/PanelNav";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Alert, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { logoutAction } from "@/server/actions/auth";
import { requirePanel } from "@/server/context";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { tenant, session, role } = await requirePanel();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-semibold">{tenant.name}</p>
            <p className="truncate text-xs text-muted">{session.user.name}</p>
          </div>
          <div className="flex items-center gap-1">
            <Link href={`/${tenant.slug}`} className={buttonClass("ghost")} target="_blank">
              {t("panel.viewPublicPage")}
            </Link>
            <ThemeToggle />
            <form action={logoutAction}>
              <button className={buttonClass("ghost")} type="submit">
                {t("auth.logout")}
              </button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-4 pb-3">
          <PanelNav role={role} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        {tenant.status === "suspended" ? <Alert>{t("panel.suspended")}</Alert> : null}
        {tenant.status === "trial" && tenant.trialEndsAt ? (
          <p className="text-sm text-muted">
            {t("panel.trialEnds", { data: formatInZone(tenant.trialEndsAt, "dd/MM/yyyy", tenant.timezone) })}
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}
