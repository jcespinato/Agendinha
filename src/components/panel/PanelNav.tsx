"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { t } from "@/i18n";
import { logoutAction } from "@/server/actions/auth";

type Role = "owner" | "manager" | "professional";

const ITEMS = [
  { href: "/app", key: "home" },
  { href: "/app/agenda", key: "agenda" },
  { href: "/app/agendamentos", key: "appointments" },
  { href: "/app/clientes", key: "customers" },
  { href: "/app/financeiro", key: "finance" },
  { href: "/app/estatisticas", key: "stats" },
  { href: "/app/crescimento", key: "growth" },
  { href: "/app/sumidos", key: "missing" },
  { href: "/app/desmarcaram", key: "cancellations" },
  { href: "/app/automacoes", key: "automations" },
  { href: "/app/servicos", key: "services" },
  { href: "/app/produtos", key: "products" },
  { href: "/app/equipe", key: "team" },
  { href: "/app/configuracoes", key: "settings" },
] as const;

type Item = (typeof ITEMS)[number];

function itemsFor(role: Role): Item[] {
  return ITEMS.filter((i) => role !== "professional" || i.href === "/app" || i.href === "/app/agenda");
}

function isActive(path: string, href: string) {
  return href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`);
}

/** Abas do topo: só em telas largas. No celular a navegação fica na barra de baixo. */
export function PanelNav({ role }: { role: Role }) {
  const path = usePathname();
  return (
    <nav aria-label={t("panel.title")} className="hidden flex-wrap gap-1 md:flex">
      {itemsFor(role).map((item) => {
        const active = isActive(path, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "inline-flex min-h-10 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium",
              active ? "bg-foreground text-background" : "text-muted hover:bg-accent-soft hover:text-foreground",
            )}
          >
            {t(`panel.nav.${item.key}`)}
          </Link>
        );
      })}
    </nav>
  );
}

/** Rótulo "// AGENDA" no topo de cada tela do painel, no estilo do site da Mozzatech. */
export function PanelEyebrow() {
  const path = usePathname();
  const item = [...ITEMS].reverse().find((i) => isActive(path, i.href));
  if (!item) return null;
  return <p className="eyebrow -mb-3" data-testid="panel-eyebrow">{`// ${t(`panel.nav.${item.key}`)}`}</p>;
}

const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  agenda: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="3" />
      <path d="M3 9.5h18M8 3v3M16 3v3" />
    </>
  ),
  customers: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.7 2.5 3 5.2" />
    </>
  ),
  finance: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="3" />
      <circle cx="12" cy="12.5" r="2.5" />
      <path d="M6 9.5v.01M18 15.5v.01" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </>
  ),
};

function Icon({ name }: { name: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  );
}

const BAR_KEYS = ["home", "agenda", "customers", "finance"] as const;

/**
 * Barra de navegação fixa embaixo, no celular: Início, Agenda, Clientes, Financeiro e "Mais",
 * que abre a lista completa com a página pública, a troca de senha e o Sair.
 */
export function MobileNav({ role, slug, support }: { role: Role; slug: string; support: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const all = itemsFor(role);
  const bar = all.filter((i) => (BAR_KEYS as readonly string[]).includes(i.key));
  const rest = all.filter((i) => !bar.includes(i));
  const moreActive = rest.some((i) => isActive(path, i.href));

  // Fecha o menu ao trocar de página e trava a rolagem do fundo enquanto ele está aberto.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const tab = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium";
  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={t("panel.more")} data-testid="mobile-menu">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("panel.closeMenu")} onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pt-3 pb-4">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
            <ul className="grid grid-cols-2 gap-2">
              {rest.map((item) => {
                const active = isActive(path, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "flex min-h-12 items-center rounded-2xl border px-4 text-sm font-medium",
                        active ? "border-accent bg-accent-soft" : "border-line",
                      )}
                    >
                      {t(`panel.nav.${item.key}`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center text-sm">
              <Link href={`/${slug}`} target="_blank" className="flex min-h-12 items-center justify-center rounded-2xl bg-accent-soft px-2 font-medium">
                {t("panel.publicPageShort")} ↗
              </Link>
              {support ? null : (
                <Link href="/app/senha" className="flex min-h-12 items-center justify-center rounded-2xl bg-accent-soft px-2 font-medium">
                  {t("password.link")}
                </Link>
              )}
              <form action={logoutAction}>
                <button type="submit" className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent-soft px-2 font-medium text-danger">
                  {t("auth.logout")}
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
      <nav
        aria-label={t("panel.title")}
        className="fixed inset-x-0 bottom-0 z-50 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        data-testid="mobile-nav"
      >
        {bar.map((item) => {
          const active = isActive(path, item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cx(tab, active ? "text-accent" : "text-muted")}>
              <Icon name={item.key} />
              {t(`panel.nav.${item.key}`)}
            </Link>
          );
        })}
        <button
          type="button"
          className={cx(tab, open || moreActive ? "text-accent" : "text-muted")}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          data-testid="mobile-more"
        >
          <Icon name="more" />
          {t("panel.more")}
        </button>
      </nav>
    </>
  );
}
