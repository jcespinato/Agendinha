import Link from "next/link";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PoweredBy } from "@/components/brand/CompanyFooter";
import { MobileNav, PanelEyebrow, PanelNav } from "@/components/panel/PanelNav";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Alert, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { logoutAction } from "@/server/actions/auth";
import { requirePanel } from "@/server/context";
import { stopSupportAction } from "@/server/actions/billing";
import { GRACE_DAYS, getSubscription } from "@/server/billing";

// O painel também vira app no celular, com a foto e o nome do negócio.
export async function generateMetadata(): Promise<Metadata> {
  const { tenant } = await requirePanel();
  return {
    manifest: `/${tenant.slug}/painel.webmanifest`,
    icons: { apple: `/${tenant.slug}/icone/180` },
    appleWebApp: { capable: true, title: tenant.name, statusBarStyle: "default" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { tenant } = await requirePanel();
  return { themeColor: tenant.primaryColor };
}

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { tenant, session, role, support } = await requirePanel();
  const sub = tenant.status === "past_due" ? await getSubscription(tenant.id) : null;
  const blocked = tenant.status === "suspended" && !support;
  return (
    <div className="min-h-dvh">
      {support ? (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-950" data-testid="support-banner">
          {t("billing.support", { nome: tenant.name })}
          <form action={stopSupportAction}>
            <button className="font-semibold underline">{t("billing.exitSupport")}</button>
          </form>
        </div>
      ) : null}
      <header className="bg-grid border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-semibold">{tenant.name}</p>
            <p className="truncate text-xs text-muted">
              {session.user.name}
              {support ? null : (
                <span className="hidden md:inline">
                  {" · "}
                  <Link href="/app/senha" className="underline-offset-2 hover:underline" data-testid="change-password-link">
                    {t("password.link")}
                  </Link>
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link href={`/${tenant.slug}`} className={`${buttonClass("ghost")} max-md:hidden`} target="_blank">
              {t("panel.viewPublicPage")}
            </Link>
            <ThemeToggle />
            <form action={logoutAction} className="hidden md:block">
              <button className={buttonClass("ghost")} type="submit">
                {t("auth.logout")}
              </button>
            </form>
          </div>
        </div>
        <div className="mx-auto hidden max-w-5xl px-4 pb-3 md:block">
          <PanelNav role={role} />
        </div>
      </header>
      <MobileNav role={role} slug={tenant.slug} support={Boolean(support)} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-5 md:py-6">
        {tenant.status === "suspended" ? (
          <Alert>
            {tenant.deletionRequestedAt ? t("billing.deleting") : t("billing.suspended")}{" "}
            {role === "owner" && !tenant.deletionRequestedAt ? (
              <Link href="/app/mensalidade" className="font-semibold underline">
                {t("billing.goToBilling")}
              </Link>
            ) : null}
          </Alert>
        ) : null}
        {tenant.status === "past_due" ? (
          <Alert>
            {t("billing.pastDue", { data: sub ? formatInZone(sub.currentPeriodEnd, "dd/MM", tenant.timezone) : "", dias: GRACE_DAYS })}{" "}
            {role === "owner" ? (
              <Link href="/app/mensalidade" className="font-semibold underline">
                {t("billing.goToBilling")}
              </Link>
            ) : null}
          </Alert>
        ) : null}
        {tenant.status === "trial" && tenant.trialEndsAt ? (
          <p className="text-sm text-muted">
            {t("panel.trialEnds", { data: formatInZone(tenant.trialEndsAt, "dd/MM/yyyy", tenant.timezone) })}
            {role === "owner" ? (
              <>
                {" · "}
                <Link href="/app/mensalidade" className="underline">
                  {t("billing.title")}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <PanelEyebrow />
        {blocked ? null : children}
      </main>
      <footer className="pb-28 text-center md:pb-8">
        <PoweredBy />
      </footer>
    </div>
  );
}
