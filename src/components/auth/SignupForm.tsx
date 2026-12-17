"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { slugify } from "@/lib/slug";
import { signupAction, type FormState } from "@/server/actions/auth";

type SlugStatus = { state: "idle" | "checking" | "ok" | "bad"; message?: string };

export function SignupForm({ baseUrl }: { baseUrl: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {});
  const [business, setBusiness] = useState(state.values?.businessName ?? "");
  const [slug, setSlug] = useState(state.values?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(false);
  const [status, setStatus] = useState<SlugStatus>({ state: "idle" });
  const fe = state.fieldErrors ?? {};

  const effectiveSlug = slugTouched ? slug : slug || slugify(business);

  useEffect(() => {
    if (!effectiveSlug) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setStatus({ state: "checking" });
      try {
        const res = await fetch(`/api/v1/slug-check?slug=${encodeURIComponent(effectiveSlug)}`, { signal: ctrl.signal });
        const body = (await res.json()) as { available: boolean; problem: string | null };
        setStatus(
          body.available
            ? { state: "ok", message: t("auth.slugAvailable") }
            : { state: "bad", message: body.problem ? t(`slugErrors.${body.problem}` as never) : undefined },
        );
      } catch {
        /* cancelado */
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [effectiveSlug]);

  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <Field label={t("auth.name")} error={fe.name}>
        <Input name="name" autoComplete="name" required defaultValue={state.values?.name} />
      </Field>
      <Field label={t("auth.businessName")} error={fe.businessName}>
        <Input name="businessName" required value={business} onChange={(e) => setBusiness(e.target.value)} />
      </Field>
      <Field
        label={t("auth.slug")}
        error={fe.slug ?? (status.state === "bad" ? status.message : null)}
        hint={
          status.state === "ok" ? (
            <span className="text-ok">
              {baseUrl}/{effectiveSlug} · {status.message}
            </span>
          ) : (
            t("auth.slugHelp")
          )
        }
      >
        <div className="flex items-center rounded-2xl border border-line bg-surface pl-4 focus-within:border-accent">
          <span className="text-sm text-muted">{baseUrl.replace(/^https?:\/\//, "")}/</span>
          <Input
            name="slug"
            required
            className="border-0 pl-1 focus:ring-0"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
          />
        </div>
      </Field>
      <Field label={t("auth.phone")} error={fe.phone}>
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="(11) 98765-4321" defaultValue={state.values?.phone} />
      </Field>
      <Field label={t("auth.email")} error={fe.email}>
        <Input name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} />
      </Field>
      <Field label={t("auth.password")} error={fe.password}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <p className="text-sm text-muted">{t("auth.signupPurpose")}</p>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="terms" required className="mt-1 size-5 accent-[var(--accent)]" />
        <span>
          {t("auth.termsAcceptBefore")}
          {/* Abre em nova aba para não perder o que já foi digitado */}
          <Link href="/termos" target="_blank" rel="noopener noreferrer" className="underline">
            {t("auth.termsLink")}
          </Link>
          {t("auth.termsAcceptMiddle")}
          <Link href="/privacidade" target="_blank" rel="noopener noreferrer" className="underline">
            {t("auth.privacyLink")}
          </Link>
          {t("auth.termsAcceptAfter")}
        </span>
      </label>
      {fe.terms ? <Alert>{fe.terms}</Alert> : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? t("common.loading") : t("auth.signup")}
      </Button>
    </form>
  );
}
