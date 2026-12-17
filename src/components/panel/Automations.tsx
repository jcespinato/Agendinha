"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { Alert, Badge, Button } from "@/components/ui";
import { t } from "@/i18n";
import type { FormState } from "@/server/actions/auth";
import { connectWhatsappAction, disconnectWhatsappAction, refreshWhatsappAction, saveAutomationAction } from "@/server/actions/automations";

export function WhatsappConnect({ state, phone }: { state: string; phone: string | null }) {
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tone = state === "connected" ? "ok" : state === "connecting" ? "warn" : "danger";
  return (
    <div className="space-y-3" data-testid="whatsapp-connect">
      <p className="flex items-center gap-2">
        <Badge tone={tone}>{t(`automations.state.${state as "connected"}`)}</Badge>
        {phone ? <span className="text-sm text-muted">{phone}</span> : null}
      </p>
      {error ? <Alert>{error}</Alert> : null}
      {qr ? (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={t("automations.qrAlt")} className="size-56 rounded-2xl border border-line bg-white p-2" />
          <p className="text-sm text-muted">{t("automations.qrHint")}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {state !== "connected" ? (
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await connectWhatsappAction();
                setQr(r.qr);
                setError(r.error ?? null);
              })
            }
          >
            {t("automations.connect")}
          </Button>
        ) : null}
        <Button variant="secondary" disabled={pending} onClick={() => start(async () => void (await refreshWhatsappAction()))}>
          {t("automations.refresh")}
        </Button>
        {state === "connected" ? (
          <Button variant="danger" disabled={pending} onClick={() => start(() => disconnectWhatsappAction())}>
            {t("automations.disconnect")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AutomationForm({ kind, enabled, template, config, vars }: { kind: string; enabled: boolean; template: string; config: Record<string, number>; vars: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAutomationAction, {});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-3"
    >
      <input type="hidden" name="kind" value={kind} />
      {state.error ? <Alert>{state.error}</Alert> : state.ok ? <Alert tone="ok">{state.ok}</Alert> : null}
      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className="size-5" /> {t("automations.enabled")}
      </label>
      <textarea name="template" defaultValue={template} rows={3} className="block w-full rounded-2xl border border-line bg-surface p-3 text-sm" aria-label={t("automations.text")} />
      <p className="text-xs text-muted">{t("automations.vars")} {vars}</p>
      {Object.entries(config).map(([k, v]) => (
        <label key={k} className="flex items-center gap-2 text-sm">
          {t(`automations.cfg.${k as "hoursBefore"}`)}
          <input name={`cfg_${k}`} type="number" min={0} max={365} defaultValue={v} className="min-h-10 w-24 rounded-xl border border-line bg-surface px-2" />
        </label>
      ))}
      <Button type="submit" variant="secondary" disabled={pending}>{t("common.save")}</Button>
    </form>
  );
}
