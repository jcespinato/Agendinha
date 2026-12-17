"use client";

import { useSyncExternalStore } from "react";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { savedBookings, type SavedBooking } from "./device";

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
let cache: { raw: string | null; list: SavedBooking[] } = { raw: null, list: [] };
const snapshot = () => {
  const raw = localStorage.getItem("agd-horarios");
  if (raw !== cache.raw) cache = { raw, list: savedBookings() };
  return cache.list;
};
const empty: SavedBooking[] = [];

export function MyBookings({ slug, timezone }: { slug: string; timezone: string }) {
  const all = useSyncExternalStore(subscribe, snapshot, () => empty);
  const list = all.filter((b) => b.slug === slug);
  const now = new Date().toISOString();
  const fmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone });
  if (list.length === 0) return <Card className="text-sm text-muted">{t("manage.myEmpty")}</Card>;
  const groups = [
    [t("manage.upcoming"), list.filter((b) => b.startsAt >= now).reverse()],
    [t("manage.past"), list.filter((b) => b.startsAt < now)],
  ] as const;
  return (
    <div className="space-y-5">
      {groups.map(([title, items]) =>
        items.length ? (
          <section key={title} className="space-y-2">
            <h2 className="font-semibold text-muted">{title}</h2>
            <ul className="space-y-2">
              {items.map((b) => (
                <li key={b.url}>
                  <a href={b.url ?? "#"} className="block rounded-3xl border border-line bg-surface p-4 hover:border-accent">
                    <span className="block font-semibold first-letter:uppercase">{fmt.format(new Date(b.startsAt))}</span>
                    <span className="block text-sm text-muted">{b.services.join(" + ")}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      <p className="text-xs text-muted">{t("manage.deviceNote")}</p>
    </div>
  );
}
