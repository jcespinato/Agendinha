"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };
type Platform = "ios" | "android" | "other";

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPad com iPadOS se apresenta como Mac, mas tem tela de toque.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "other";
}

function isInstalled(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * "Salvar como app" (RF-39): mostra a foto e o nome do negócio e instala a página na tela
 * inicial. No Android usa o pedido do navegador; no iPhone ensina o caminho pelo Compartilhar.
 */
export function InstallApp({ name, iconUrl, storageKey, hint }: { name: string; iconUrl: string; storageKey: string; hint: string }) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [hidden, setHidden] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as PromptEvent);
    };
    const onInstalled = () => setHidden(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // Lido depois da montagem: o servidor não sabe qual é o celular.
    queueMicrotask(() => {
      setPlatform(detectPlatform());
      setHidden(isInstalled() || localStorage.getItem(storageKey) === "1");
    });
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [storageKey]);

  // No computador só aparece quando o navegador oferece a instalação.
  if (hidden || !platform || (platform === "other" && !evt)) return null;

  const install = async () => {
    if (evt) {
      await evt.prompt();
      const choice = await evt.userChoice?.catch(() => null);
      setEvt(null);
      if (choice?.outcome === "accepted") setHidden(true);
      return;
    }
    setHelp(true);
  };

  return (
    <div className="w-full rounded-3xl border border-line bg-surface p-4" data-testid="install-app">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={iconUrl} alt="" width={56} height={56} className="size-14 shrink-0 rounded-2xl border border-line object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{t("install.title", { nome: name })}</p>
          <p className="text-sm text-muted">{hint}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void install()} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-foreground px-4 text-sm font-semibold text-background" data-testid="install-app-button">
          {t("install.button")}
        </button>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem(storageKey, "1");
            setHidden(true);
          }}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted"
        >
          {t("install.later")}
        </button>
      </div>
      {help ? (
        <ol className="mt-3 space-y-2 rounded-2xl bg-accent-soft p-3 text-sm" data-testid="install-app-help">
          {(platform === "ios" ? (["ios1", "ios2", "ios3"] as const) : (["android1", "android2", "android3"] as const)).map((k, i) => (
            <li key={k} className="flex gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-semibold">{i + 1}</span>
              <span>{t(`install.${k}`)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
