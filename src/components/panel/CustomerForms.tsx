"use client";

import { startTransition, useActionState, useTransition } from "react";
import { Alert, Button, Field, Input, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import type { FormState } from "@/server/actions/auth";
import { exportCustomerDataAction, importCustomersAction, updateCustomerAction } from "@/server/actions/customers";

const keep = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => action(fd));
};

type C = { id: string; name: string; email: string | null; birthDate: string | null; notes: string | null; tags: string[] };

export function CustomerEditForm({ c }: { c: C }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateCustomerAction, {});
  return (
    <form onSubmit={keep(action)} className="space-y-3">
      <input type="hidden" name="id" value={c.id} />
      {state.error ? <Alert>{state.error}</Alert> : state.ok ? <Alert tone="ok">{state.ok}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("agenda.customerName")} error={state.fieldErrors?.name}><Input name="name" defaultValue={c.name} /></Field>
        <Field label={t("auth.email")} error={state.fieldErrors?.email}><Input name="email" type="email" defaultValue={c.email ?? ""} /></Field>
        <Field label={t("customers.birth")}><Input name="birthDate" type="date" defaultValue={c.birthDate ?? ""} /></Field>
        <Field label={t("customers.tags")} hint={t("customers.tagsHint")}><Input name="tags" defaultValue={c.tags.join(", ")} /></Field>
      </div>
      <Field label={t("customers.notes")}>
        <textarea name="notes" defaultValue={c.notes ?? ""} rows={3} className="block w-full rounded-2xl border border-line bg-surface p-3" />
      </Field>
      <Button type="submit" disabled={pending}>{t("common.save")}</Button>
    </form>
  );
}

export function ImportForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(importCustomersAction, {});
  return (
    <form onSubmit={keep(action)} className="space-y-3">
      {state.error ? <Alert>{state.error}</Alert> : state.ok ? <Alert tone="ok">{state.ok}</Alert> : null}
      <p className="text-sm text-muted">{t("customers.importHint")}</p>
      <input name="file" type="file" accept=".csv,text/csv" className="block text-sm" />
      <Button type="submit" variant="secondary" disabled={pending}>{t("customers.import")}</Button>
    </form>
  );
}

export function ExportCustomerButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={buttonClass("secondary")}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const json = await exportCustomerDataAction(id);
          if (!json) return;
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
          a.download = `dados-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
          a.click();
          URL.revokeObjectURL(a.href);
        })
      }
    >
      {t("lgpd.export")}
    </button>
  );
}
