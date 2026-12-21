"use client";

import { startTransition, useActionState, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { slugify } from "@/lib/slug";
import { createBusinessAction } from "@/server/actions/admin";
import type { FormState } from "@/server/actions/auth";
import { DurationSelect, PlanSelect, ProfileFields } from "./fields";
import { PhotoInput } from "./PhotoInput";

let nextKey = 1;

/** Cadastro completo de um empreendimento: dados, logo, dono e serviços com foto e preço. */
export function CreateBusinessForm({ prices }: { prices: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createBusinessAction, {});
  const [rows, setRows] = useState<number[]>([0]);
  const [pros, setPros] = useState<number[]>([]);
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const fe = state.fieldErrors ?? {};

  return (
    <form
      className="space-y-5"
      // onSubmit (e não action=) para não limpar o formulário quando há erro de validação.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {state.error ? <Alert>{state.error}</Alert> : null}

      <Card>
        <h2 className="mb-4 font-display text-xl font-semibold">{t("adminBiz.sectionBusiness")}</h2>
        <div
          onInput={(e) => {
            const el = e.target as HTMLInputElement;
            if (el.name === "name" && !slugTouched) setSlug(slugify(el.value));
          }}
        >
          <ProfileFields fe={fe} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={t("auth.slug")} error={fe.slug} hint={t("auth.slugHelp")}>
            <Input
              name="slug"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
            />
          </Field>
          <PhotoInput name="logo" label={t("adminBiz.logo")} round />
          <Field label={t("plans.label")}>
            <PlanSelect defaultValue="profissional" prices={prices} />
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-xl font-semibold">{t("adminBiz.sectionServices")}</h2>
        {fe.services ? <div className="mt-3"><Alert>{fe.services}</Alert></div> : null}
        <ol className="mt-4 space-y-4">
          {rows.map((key, i) => (
            <li key={key} className="rounded-2xl border border-line p-4" data-testid="service-row">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("adminBiz.serviceName")}>
                  <Input name="svc_name" required={i === 0} />
                </Field>
                <Field label={t("adminBiz.serviceCategory")} hint={t("adminBiz.serviceCategoryHint")}>
                  <Input name="svc_category" />
                </Field>
                <Field label={t("adminBiz.serviceDuration")}>
                  <DurationSelect name="svc_duration" />
                </Field>
                <Field label={t("adminBiz.servicePrice")} error={fe[`svc_price_${i}`]}>
                  <Input name="svc_price" inputMode="decimal" placeholder="45,00" required={i === 0} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label={t("adminBiz.serviceDescription")}>
                    <Input name="svc_description" />
                  </Field>
                </div>
                <PhotoInput name="svc_photo" label={t("adminBiz.servicePhoto")} />
                {rows.length > 1 ? (
                  <div className="flex items-end justify-end">
                    <Button type="button" variant="ghost" onClick={() => setRows(rows.filter((r) => r !== key))}>
                      {t("adminBiz.removeService")}
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => setRows([...rows, nextKey++])}>
          + {t("adminBiz.addService")}
        </Button>
      </Card>

      <Card>
        <h2 className="font-display text-xl font-semibold">{t("adminBiz.sectionPros")}</h2>
        <p className="mt-1 text-sm text-muted">{t("adminBiz.prosHint")}</p>
        {fe.professionals ? <div className="mt-3"><Alert>{fe.professionals}</Alert></div> : null}
        <label className="mt-4 flex items-center gap-3 text-sm">
          <input type="checkbox" name="ownerWorks" defaultChecked className="size-5 accent-[var(--accent-fill)]" />
          {t("adminBiz.ownerWorks")}
        </label>
        <ol className="mt-4 space-y-4">
          {pros.map((key) => (
            <li key={key} className="space-y-3 rounded-2xl border border-line p-4" data-testid="pro-row">
              <input type="hidden" name="pro_keys" value={key} />
              {fe[`pro_${key}`] ? <Alert>{fe[`pro_${key}`]}</Alert> : null}
              <PhotoInput name={`pro_${key}_photo`} label={t("team.photo")} round />
              <Field label={t("adminBiz.proName")}>
                <Input name={`pro_${key}_name`} required />
              </Field>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">{t("adminBiz.proDays")}</legend>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <label key={d} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
                      <input type="checkbox" name={`pro_${key}_d${d}`} defaultChecked={d !== 0} className="size-4 accent-[var(--accent-fill)]" />
                      {t("adminBiz.weekdaysLong").split(",")[d].slice(0, 3)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label={t("adminBiz.proFrom")}>
                  <Input type="time" name={`pro_${key}_start`} defaultValue="08:00" step={900} />
                </Field>
                <Field label={t("adminBiz.proTo")}>
                  <Input type="time" name={`pro_${key}_end`} defaultValue="18:00" step={900} />
                </Field>
                <Field label={t("adminBiz.proLunchFrom")}>
                  <Input type="time" name={`pro_${key}_lunch_start`} defaultValue="12:00" step={900} />
                </Field>
                <Field label={t("adminBiz.proLunchTo")}>
                  <Input type="time" name={`pro_${key}_lunch_end`} defaultValue="13:00" step={900} />
                </Field>
              </div>
              <Button type="button" variant="ghost" onClick={() => setPros(pros.filter((r) => r !== key))}>
                {t("adminBiz.removePro")}
              </Button>
            </li>
          ))}
        </ol>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => setPros([...pros, nextKey++])} data-testid="add-pro">
          + {t("adminBiz.addPro")}
        </Button>
      </Card>

      <Card>
        <h2 className="font-display text-xl font-semibold">{t("adminBiz.sectionOwner")}</h2>
        <p className="mt-1 text-sm text-muted">{t("adminBiz.ownerHint")}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={t("admin.ownerName")} error={fe.ownerName}>
            <Input name="ownerName" required autoComplete="off" />
          </Field>
          <Field label={t("admin.ownerEmail")} error={fe.ownerEmail}>
            <Input name="ownerEmail" type="email" required autoComplete="off" />
          </Field>
          <Field label={t("admin.ownerPassword")} error={fe.ownerPassword}>
            <Input name="ownerPassword" type="password" minLength={8} autoComplete="new-password" />
          </Field>
        </div>
      </Card>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? t("common.loading") : t("adminBiz.createSubmit")}
      </Button>
    </form>
  );
}
