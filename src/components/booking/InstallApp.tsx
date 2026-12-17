"use client";

import { useEffect, useState } from "react";
import { t } from "@/i18n";

type PromptEvent = Event & { prompt: () => Promise<void> };

/** Registra o service worker e mostra "Instalar app" quando o navegador permite (RF-39). */
export function InstallApp() {
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as PromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (!evt) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void evt.prompt();
        setEvt(null);
      }}
      className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium"
    >
      {t("public.installApp")}
    </button>
  );
}
