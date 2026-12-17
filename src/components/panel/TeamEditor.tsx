"use client";

import { startTransition, useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { PhotoInput } from "@/components/admin/PhotoInput";
import type { FormState } from "@/server/actions/auth";
import { grantAccessAction, removeProfessionalAction, saveProfessionalAction } from "@/server/actions/team";

type Pro = {
  id: string;
  name: string;
  photoUrl?: string | null;
  active: boolean;
  commissionBps: number;
  email: string | null;
  serviceIds: string[];
  hours: { weekday: number; intervals: { start: number; end: number }[] }[];
};
type Svc = { id: string; name: string };

const WEEK = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const keep = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => action(fd));
};

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.ok) return <Alert tone="ok">{state.ok}</Alert>;
  return null;
}

const DEFAULT_HOURS = Array.from({ length: 7 }, (_, wd) => ({
  weekday: wd,
  intervals: wd === 0 ? [] : wd === 6 ? [{ start: 540, end: 780 }] : [{ start: 540, end: 720 }, { start: 780, end: 1080 }],
}));

export function ProfessionalForm({ pro, services }: { pro?: Pro; services: Svc[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProfessionalAction, {});
  const hours = pro?.hours ?? DEFAULT_HOURS;
  return (
    <form onSubmit={keep(action)} className="space-y-4" data-testid="pro-form">
      {pro ? <input type="hidden" name="id" value={pro.id} /> : null}
      <Feedback state={state} />
      <PhotoInput name="photo" label={t("team.photo")} current={pro?.photoUrl} round />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("team.name")} error={state.fieldErrors?.name}>
          <Input name="name" defaultValue={pro?.name} required />
        </Field>
        <Field label={t("team.commission")} hint={t("team.commissionHint")}>
          <Input name="commission" inputMode="decimal" defaultValue={pro ? String(pro.commissionBps / 100).replace(".", ",") : "0"} />
        </Field>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="active" defaultChecked={pro?.active ?? true} className="size-5" /> {t("team.active")}
      </label>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t("team.hours")}</legend>
        <p className="text-xs text-muted">{t("team.hoursHint")}</p>
        <div className="space-y-2">
          {hours.map((d) => {
            const [a, b] = d.intervals;
            return (
              <div key={d.weekday} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name={`d${d.weekday}_on`} defaultChecked={d.intervals.length > 0} /> {WEEK[d.weekday]}
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  <input type="time" step={900} name={`d${d.weekday}_s1`} defaultValue={a ? hhmm(a.start) : "09:00"} className="min-h-10 rounded-xl border border-line bg-surface px-2" aria-label={`${WEEK[d.weekday]} início`} />
                  <span>–</span>
                  <input type="time" step={900} name={`d${d.weekday}_e1`} defaultValue={a ? hhmm(a.end) : "12:00"} className="min-h-10 rounded-xl border border-line bg-surface px-2" aria-label={`${WEEK[d.weekday]} fim`} />
                  <span className="px-1 text-muted">{t("team.and")}</span>
                  <input type="time" step={900} name={`d${d.weekday}_s2`} defaultValue={b ? hhmm(b.start) : ""} className="min-h-10 rounded-xl border border-line bg-surface px-2" aria-label={`${WEEK[d.weekday]} volta da pausa`} />
                  <span>–</span>
                  <input type="time" step={900} name={`d${d.weekday}_e2`} defaultValue={b ? hhmm(b.end) : ""} className="min-h-10 rounded-xl border border-line bg-surface px-2" aria-label={`${WEEK[d.weekday]} fim do segundo período`} />
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t("team.services")}</legend>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <label key={s.id} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
              <input type="checkbox" name="services" value={s.id} defaultChecked={pro ? pro.serviceIds.includes(s.id) : true} /> {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending}>{pro ? t("team.save") : t("team.add")}</Button>
    </form>
  );
}

export function AccessForm({ pro }: { pro: Pro }) {
  const [state, action, pending] = useActionState<FormState, FormData>(grantAccessAction, {});
  if (pro.email) return <p className="text-sm text-muted">{t("team.hasAccess", { email: pro.email })}</p>;
  return (
    <form onSubmit={keep(action)} className="space-y-3">
      <input type="hidden" name="id" value={pro.id} />
      <p className="text-sm text-muted">{t("team.accessHint")}</p>
      <Feedback state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("auth.email")} error={state.fieldErrors?.email}>
          <Input name="email" type="email" />
        </Field>
        <Field label={t("auth.password")}>
          <Input name="password" type="password" autoComplete="new-password" />
        </Field>
      </div>
      <Button type="submit" variant="secondary" disabled={pending}>{t("team.grant")}</Button>
    </form>
  );
}

export function RemoveProfessional({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={removeProfessionalAction}
      onSubmit={(e) => {
        if (!window.confirm(t("team.confirmRemove", { nome: name }))) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger">{t("team.remove")}</Button>
    </form>
  );
}
