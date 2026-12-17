"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { adminCreateTenantAction } from "@/server/actions/admin";
import type { FormState } from "@/server/actions/auth";

export function CreateTenantForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(adminCreateTenantAction, {});
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {state.error ? <div className="sm:col-span-2"><Alert>{state.error}</Alert></div> : null}
      {state.ok ? <div className="sm:col-span-2"><Alert tone="ok">{state.ok}</Alert></div> : null}
      <Field label={t("auth.businessName")} error={fe.businessName}>
        <Input name="businessName" required defaultValue={v.businessName} />
      </Field>
      <Field label={t("auth.slug")} error={fe.slug} hint={t("auth.slugHelp")}>
        <Input name="slug" required defaultValue={v.slug} />
      </Field>
      <Field label={t("admin.ownerName")} error={fe.ownerName}>
        <Input name="ownerName" required defaultValue={v.ownerName} />
      </Field>
      <Field label={t("admin.ownerEmail")} error={fe.ownerEmail}>
        <Input name="ownerEmail" type="email" required defaultValue={v.ownerEmail} />
      </Field>
      <Field label={t("admin.ownerPassword")} error={fe.ownerPassword}>
        <Input name="ownerPassword" type="password" minLength={8} />
      </Field>
      <Field label={t("auth.phone")} error={fe.phone}>
        <Input name="phone" type="tel" defaultValue={v.phone} />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {t("admin.create")}
        </Button>
      </div>
    </form>
  );
}
