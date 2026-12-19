"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { changePasswordAction, type FormState } from "@/server/actions/auth";

export function ChangePasswordForm({ forced }: { forced: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" data-testid="password-form">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <Field label={forced ? t("password.currentForced") : t("password.current")} error={fe.current}>
        <Input name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label={t("password.new")} error={fe.password}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label={t("password.confirm")} error={fe.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? t("common.loading") : t("password.save")}
      </Button>
    </form>
  );
}
