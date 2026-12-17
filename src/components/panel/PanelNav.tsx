"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";
import { t } from "@/i18n";

const ITEMS = [
  { href: "/app", key: "home" },
  { href: "/app/agenda", key: "agenda" },
  { href: "/app/clientes", key: "customers" },
] as const;

export function PanelNav() {
  const path = usePathname();
  return (
    <nav aria-label={t("panel.title")} className="flex gap-1 overflow-x-auto">
      {ITEMS.map((item) => {
        const active = item.href === "/app" ? path === "/app" : path.startsWith(item.href);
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
