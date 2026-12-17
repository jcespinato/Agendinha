"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";
import { t } from "@/i18n";

const ITEMS = [
  { href: "/app", key: "home" },
  { href: "/app/agenda", key: "agenda" },
  { href: "/app/agendamentos", key: "appointments" },
  { href: "/app/clientes", key: "customers" },
  { href: "/app/financeiro", key: "finance" },
  { href: "/app/estatisticas", key: "stats" },
  { href: "/app/produtos", key: "products" },
  { href: "/app/crescimento", key: "growth" },
  { href: "/app/sumidos", key: "missing" },
  { href: "/app/desmarcaram", key: "cancellations" },
  { href: "/app/automacoes", key: "automations" },
  { href: "/app/servicos", key: "services" },
  { href: "/app/equipe", key: "team" },
  { href: "/app/configuracoes", key: "settings" },
] as const;

export function PanelNav({ role }: { role: "owner" | "manager" | "professional" }) {
  const path = usePathname();
  return (
    <nav aria-label={t("panel.title")} className="flex gap-1 overflow-x-auto">
      {ITEMS.filter((i) => role !== "professional" || i.href === "/app" || i.href === "/app/agenda").map((item) => {
        const active = item.href === "/app" ? path === "/app" : path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium",
              active ? "bg-accent text-accent-contrast" : "text-foreground hover:bg-accent-soft",
            )}
          >
            {t(`panel.nav.${item.key}`)}
          </Link>
        );
      })}
    </nav>
  );
}
