"use client";

import { startTransition, useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { t } from "@/i18n";
import type { FormState } from "@/server/actions/auth";
import { saveRulesAction } from "@/server/actions/settings";

type Rules = { minAdvanceMinutes: number; maxAdvanceDays: number; cancelAdvanceMinutes: number; slotStepMinutes: number; allowMultipleServices: boolean; requireManualApproval: boolean };

const sel = "block min-h-11 w-full rounded-2xl border border-line bg-surface px-3";
const ADVANCE = [[0, "Sem mínimo"], [30, "30 minutos"], [60, "1 hora"], [120, "2 horas"], [240, "4 horas"], [720, "12 horas"], [1440, "1 dia"], [2880, "2 dias"]] as const;
const WINDOW = [7, 15, 30, 60, 90, 180] as const;
const STEPS = [10, 15, 20, 30, 60] as const;

export function RulesForm({ rules }: { rules: Rules }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRulesAction, {});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-4"
    >
      {state.error ? <Alert>{state.error}</Alert> : state.ok ? <Alert tone="ok">{state.ok}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("settings.minAdvance")}>
          <select name="minAdvanceMinutes" defaultValue={rules.minAdvanceMinutes} className={sel}>
            {ADVANCE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label={t("settings.maxAdvance")}>
          <select name="maxAdvanceDays" defaultValue={rules.maxAdvanceDays} className={sel}>
            {WINDOW.map((v) => <option key={v} value={v}>{v} dias</option>)}
          </select>
        </Field>
        <Field label={t("settings.cancelAdvance")}>
          <select name="cancelAdvanceMinutes" defaultValue={rules.cancelAdvanceMinutes} className={sel}>
            {ADVANCE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label={t("settings.step")}>
          <select name="slotStepMinutes" defaultValue={rules.slotStepMinutes} className={sel}>
            {STEPS.map((v) => <option key={v} value={v}>A cada {v} min</option>)}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowMultipleServices" defaultChecked={rules.allowMultipleServices} className="size-5" /> {t("settings.multiple")}</label>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="requireManualApproval" defaultChecked={rules.requireManualApproval} className="size-5" /> {t("settings.approval")}</label>
      <Button type="submit" disabled={pending}>{t("common.save")}</Button>
    </form>
  );
}
