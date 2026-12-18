"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { centsToInput } from "@/lib/money";
import { addServiceAction, removeServiceAction, updateBusinessAction, updateServiceAction } from "@/server/actions/admin";
import type { FormState } from "@/server/actions/auth";
import { DurationSelect, ProfileFields } from "./fields";
import { PhotoInput } from "./PhotoInput";

type Svc = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  durationMinutes: number;
  priceCents: number;
  photoUrl: string | null;
  active: boolean;
  hours?: { weekday: number; start: number; end: number }[] | null;
};

type Biz = {
  id: string;
  name: string;
  whatsapp: string | null;
  primaryColor: string;
  about: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  instagram: string | null;
  logoUrl: string | null;
};

/** Envia sem o reset automático do React (que apagaria os campos se houver erro). */
function submitKeeping(action: (fd: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.ok) return <Alert tone="ok">{state.ok}</Alert>;
  return null;
}

/** `simple`: no painel do empreendedor, cor e foto ficam na Aparência. */
export function ProfileEditor({ biz, simple }: { biz: Biz; simple?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateBusinessAction, {});
  return (
    <form onSubmit={submitKeeping(action)} className="space-y-4">
      <input type="hidden" name="tenantId" value={biz.id} />
      <Feedback state={state} />
      <ProfileFields v={biz} fe={state.fieldErrors} hideColor={simple} />
      {simple ? null : <PhotoInput name="logo" label={t("adminBiz.logo")} current={biz.logoUrl} round />}
      <Button type="submit" disabled={pending}>
        {t("adminBiz.saveProfile")}
      </Button>
    </form>
  );
}

function ServiceFields({ svc, fe = {} }: { svc?: Svc; fe?: Record<string, string> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("adminBiz.serviceName")} error={fe.name}>
        <Input name="name" required defaultValue={svc?.name} />
      </Field>
      <Field label={t("adminBiz.serviceCategory")}>
        <Input name="category" defaultValue={svc?.category ?? ""} />
      </Field>
      <Field label={t("adminBiz.serviceDuration")}>
        <DurationSelect name="duration" defaultValue={svc?.durationMinutes ?? 30} />
      </Field>
      <Field label={t("adminBiz.servicePrice")} error={fe.price}>
        <Input name="price" inputMode="decimal" required placeholder="45,00" defaultValue={svc ? centsToInput(svc.priceCents) : ""} />
      </Field>
      <div className="sm:col-span-2">
        <Field label={t("adminBiz.serviceDescription")}>
          <Input name="description" defaultValue={svc?.description ?? ""} />
        </Field>
      </div>
      <PhotoInput name="photo" label={t("adminBiz.servicePhoto")} current={svc?.photoUrl} />
      <div className="sm:col-span-2">
        <ServiceHoursFields hours={svc?.hours ?? null} error={fe.hours} />
      </div>
    </div>
  );
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Dias e faixa de horário em que o serviço pode ser marcado (vazio = segue a jornada). */
export function ServiceHoursFields({ hours, error }: { hours: { weekday: number; start: number; end: number }[] | null; error?: string }) {
  const [custom, setCustom] = useState(!!hours?.length);
  const names = t("adminBiz.weekdaysLong").split(",");
  return (
    <fieldset className="space-y-3 rounded-2xl border border-line p-4" data-testid="service-hours">
      <legend className="px-1 text-sm font-semibold">{t("adminBiz.serviceHoursTitle")}</legend>
      <label className="flex items-center gap-3 text-sm">
        <input type="radio" name="hoursMode" value="all" checked={!custom} onChange={() => setCustom(false)} className="size-5 accent-[var(--accent-fill)]" />
        {t("adminBiz.serviceHoursAll")}
      </label>
      <label className="flex items-center gap-3 text-sm">
        <input type="radio" name="hoursMode" value="custom" checked={custom} onChange={() => setCustom(true)} className="size-5 accent-[var(--accent-fill)]" />
        {t("adminBiz.serviceHoursCustom")}
      </label>
      {custom ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">{t("adminBiz.serviceHoursHint")}</p>
          {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
            const h = hours?.find((x) => x.weekday === wd);
            return (
              <div key={wd} className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex w-28 items-center gap-2">
                  <input type="checkbox" name={`h_${wd}_on`} defaultChecked={!!h || (!hours?.length && wd !== 0)} className="size-5 accent-[var(--accent-fill)]" />
                  {names[wd]}
                </label>
                <span className="text-muted">{t("adminBiz.serviceHoursFrom")}</span>
                <input type="time" name={`h_${wd}_start`} defaultValue={hhmm(h?.start ?? 480)} step={900} aria-label={`${names[wd]} ${t("adminBiz.serviceHoursFrom")}`} className="min-h-10 rounded-xl border border-line bg-surface px-2" />
                <span className="text-muted">{t("adminBiz.serviceHoursTo")}</span>
                <input type="time" name={`h_${wd}_end`} defaultValue={hhmm(h?.end ?? 1080)} step={900} aria-label={`${names[wd]} ${t("adminBiz.serviceHoursTo")}`} className="min-h-10 rounded-xl border border-line bg-surface px-2" />
              </div>
            );
          })}
        </div>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </fieldset>
  );
}

export function ServiceEditor({ tenantId, svc }: { tenantId: string; svc: Svc }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateServiceAction, {});
  return (
    <details className="rounded-2xl border border-line" data-testid="service-editor">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2">
        {svc.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={svc.photoUrl} alt="" className="size-10 rounded-xl object-cover" />
        ) : (
          <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-sm">{svc.name.charAt(0)}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{svc.name}</span>
          <span className="text-sm text-muted">
            {svc.durationMinutes} min · R$ {centsToInput(svc.priceCents)}
            {svc.active ? "" : " · oculto"}
          </span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-line p-4">
        <form onSubmit={submitKeeping(action)} className="space-y-3">
          <input type="hidden" name="tenantId" value={tenantId} />
          <input type="hidden" name="serviceId" value={svc.id} />
          <Feedback state={state} />
          <ServiceFields svc={svc} fe={state.fieldErrors} />
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="active" defaultChecked={svc.active} className="size-5 accent-[var(--accent-fill)]" />
            {t("adminBiz.serviceActive")}
          </label>
          <Button type="submit" disabled={pending}>
            {t("adminBiz.saveService")}
          </Button>
        </form>
        <form
          action={removeServiceAction}
          onSubmit={(e) => {
            if (!window.confirm(t("adminBiz.confirmDelete", { nome: svc.name }))) e.preventDefault();
          }}
        >
          <input type="hidden" name="tenantId" value={tenantId} />
          <input type="hidden" name="serviceId" value={svc.id} />
          <Button type="submit" variant="danger">
            {t("adminBiz.deleteService")}
          </Button>
        </form>
      </div>
    </details>
  );
}

export function AddServiceForm({ tenantId }: { tenantId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addServiceAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <Card>
      <h3 className="mb-3 font-display text-lg font-semibold">{t("adminBiz.addService")}</h3>
      <form ref={ref} onSubmit={submitKeeping(action)} className="space-y-3">
        <input type="hidden" name="tenantId" value={tenantId} />
        <Feedback state={state} />
        <ServiceFields fe={state.fieldErrors} />
        <Button type="submit" disabled={pending}>
          {t("adminBiz.addService")}
        </Button>
      </form>
    </Card>
  );
}
