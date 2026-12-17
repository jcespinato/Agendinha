"use client";

import { startTransition, useActionState, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { slugify } from "@/lib/slug";
import { createBusinessAction } from "@/server/actions/admin";
import type { FormState } from "@/server/actions/auth";
import { DurationSelect, ProfileFields } from "./fields";
import { PhotoInput } from "./PhotoInput";

let nextKey = 1;

/** Cadastro completo de um empreendimento: dados, logo, dono e serviços com foto e preço. */
export function CreateBusinessForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createBusinessAction, {});
  const [rows, setRows] = useState<number[]>([0]);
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
        <p className="mt-3 text-sm text-muted">{t("adminBiz.hoursNote")}</p>
      </Card>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? t("common.loading") : t("adminBiz.createSubmit")}
      </Button>
    </form>
  );
}
