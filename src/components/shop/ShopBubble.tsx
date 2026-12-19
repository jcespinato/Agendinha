"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { waLink } from "@/lib/phone";
import { formatMoney } from "@/lib/time";

export type ShopItem = { id: string; name: string; description: string | null; photoUrl: string | null; priceCents: number; stock: number };

/** Ícone de conveniência (garrafa e frasco), usado quando o produto não tem foto. */
function ConvenienceIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 4h4v4l2 3v16a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V11l2-3z" />
      <path d="M8 16h8" />
      <path d="M20 13h6l1 4v10a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V17z" />
      <path d="M21 13v-3h4v3" />
    </svg>
  );
}

/**
 * Bolinha flutuante no canto inferior direito da página do negócio. Ao tocar, abre os produtos
 * (conveniência: bebidas, shampoo...). O cliente reserva pelo WhatsApp e paga na retirada.
 */
export function ShopBubble({ items, phone, businessName }: { items: ShopItem[]; phone: string | null; businessName: string }) {
  const [open, setOpen] = useState(false);
  const cover = items.find((i) => i.photoUrl)?.photoUrl ?? null;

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

  if (!items.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("shop.open", { n: items.length })}
        data-testid="shop-bubble"
        className="fixed right-4 bottom-24 z-30 size-16 rounded-full shadow-lg transition-transform active:scale-95"
      >
        <span className="grid size-full place-items-center overflow-hidden rounded-full border-4 border-surface bg-accent text-accent-contrast ring-1 ring-line">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" className="size-full object-cover" />
          ) : (
            <ConvenienceIcon className="size-8" />
          )}
        </span>
        <span className="absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full border-2 border-surface bg-foreground px-1 text-xs font-bold text-background">
          {items.length}
        </span>
      </button>
      {open ? (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={t("shop.title")} data-testid="shop-sheet">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("shop.close")} onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-xl overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold">{t("shop.title")}</h2>
                <p className="text-sm text-muted">{t("shop.hint")}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-lg" aria-label={t("shop.close")}>
                ×
              </button>
            </div>
            <ul className="mt-4 divide-y divide-line" data-testid="shop">
              {items.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft text-accent-ink">
                    {p.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photoUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <ConvenienceIcon className="size-7" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.name}</p>
                    {p.description ? <p className="truncate text-sm text-muted">{p.description}</p> : null}
                    <p className="text-sm font-semibold">{formatMoney(p.priceCents)}</p>
                  </div>
                  {p.stock < 1 ? (
                    <span className="text-sm text-muted">{t("shop.out")}</span>
                  ) : phone ? (
                    <a
                      className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-accent px-4 text-sm font-semibold text-accent-contrast"
                      href={waLink(phone, t("shop.message", { negocio: businessName, produto: p.name, preco: formatMoney(p.priceCents) }))}
                      target="_blank"
                      rel="noopener"
                    >
                      {t("shop.want")}
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
