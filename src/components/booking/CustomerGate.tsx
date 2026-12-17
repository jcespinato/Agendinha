"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";

/**
 * Primeira tela da página pública: nome e WhatsApp do cliente (cadastro obrigatório antes
 * de ver a agenda). Fica salvo neste aparelho, por negócio; o servidor cria o cliente.
 */
export type Registered = { name: string; phone: string };
const Ctx = createContext<{ who: Registered | null; reset: () => void }>({ who: null, reset: () => {} });
export const useRegistered = () => useContext(Ctx);

const key = (slug: string) => `agd-cadastro:${slug}`;

const EVENT = "agd-cadastro";
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}
function parse(raw: string | null): Registered | null {
  try {
    const v = JSON.parse(raw || "null") as Partial<Registered> | null;
    return v?.name && v?.phone ? { name: v.name, phone: v.phone } : null;
  } catch {
    return null;
  }
}
function safeGet(k: string) {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
}

export function CustomerGate({ slug, header, children }: { slug: string; header: ReactNode; children: ReactNode }) {
  // null = ainda no servidor/hidratando; "" = sem cadastro neste aparelho.
  const raw = useSyncExternalStore(subscribe, () => safeGet(key(slug)), () => null);
  const who = raw === null ? undefined : parse(raw);
  const setWho = (v: Registered | null) => {
    try {
      if (v) localStorage.setItem(key(slug), JSON.stringify(v));
      else localStorage.removeItem(key(slug));
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  };
  // Sugere o nome e o WhatsApp usados em outro negócio neste aparelho (só roda no cliente).
  const [name, setName] = useState(() => (typeof window === "undefined" ? "" : (parse(safeGet("agd-cliente"))?.name ?? "")));
  const [phone, setPhone] = useState(() => (typeof window === "undefined" ? "" : (parse(safeGet("agd-cliente"))?.phone ?? "")));
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});


  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await fetch(`/api/v1/public/${slug}/cadastro`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, phone, consent }),
      });
      const json = await r.json();
      if (!r.ok) {
        const err = json.error ?? {};
        if (err.code === "validation_error" && Array.isArray(err.details)) {
          const fe: Record<string, string> = {};
          for (const i of err.details as { path: string[]; message: string }[]) fe[i.path[0]] = i.message;
          setFieldErrors(fe);
        } else setError(err.message ?? t("booking.error"));
        return;
      }
      const reg = { name: name.trim(), phone };
      try {
        localStorage.setItem("agd-cliente", JSON.stringify(reg));
      } catch {}
      setWho(reg);
      window.scrollTo({ top: 0 });
    } catch {
      setError(t("booking.error"));
    } finally {
      setBusy(false);
    }
  }

  const reset = () => {
    setWho(null);
    window.scrollTo({ top: 0 });
  };

  if (who === undefined) return <div className="min-h-dvh">{header}</div>;
  if (who) return <Ctx.Provider value={{ who, reset }}>{children}</Ctx.Provider>;

  return (
    <div className="min-h-dvh">
      {header}
      <main className="mx-auto max-w-md px-5 pb-16">
        <form onSubmit={submit} className="space-y-4 rounded-[2rem] border border-line bg-surface p-5 shadow-sm" data-testid="customer-gate" noValidate>
          <div>
            <h1 className="font-display text-2xl font-semibold">{t("public.signupTitle")}</h1>
            <p className="mt-1 text-sm text-muted">{t("public.signupText")}</p>
          </div>
          {error ? (
            <p role="status" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Field label={t("booking.yourName")} error={fieldErrors.name}>
            <Input name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label={t("booking.yourWhatsapp")} error={fieldErrors.phone}>
            <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="consent" className="mt-1 size-5 accent-[var(--accent-fill)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{t("booking.consent")}</span>
          </label>
          <Button type="submit" className="w-full" disabled={busy || name.trim().length < 2 || !phone.trim() || !consent} data-testid="gate-submit">
            {busy ? t("public.signupSending") : t("public.signupCta")}
          </Button>
        </form>
      </main>
    </div>
  );
}
