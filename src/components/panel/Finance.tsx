"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { addExpenseAction, chargeNowAction, removeExpenseAction, savePixAction, setChargesOffAction } from "@/server/actions/finance";

export function ChargeButton({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await chargeNowAction(customerId);
            if (!r.ok) return setNote(r.error ?? null);
            if (r.queued) setNote(t("finance.chargeQueued"));
            else if (r.link) {
              setNote(t("finance.chargeOpen"));
              window.open(r.link, "_blank", "noopener");
            }
          })
        }
      >
        {t("finance.chargeNow")}
      </Button>
      {note ? <span className="text-xs text-muted">{note}</span> : null}
    </span>
  );
}

export function ExpenseForm({ today }: { today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [d, setD] = useState({ description: "", category: "", amount: "", spentOn: today });
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3 rounded-3xl border border-line p-4">
      {err ? <Alert>{err}</Alert> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("finance.description")}>
          <Input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
        </Field>
        <Field label={t("finance.amount")}>
          <Input inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} />
        </Field>
        <Field label={t("finance.category")}>
          <Input value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })} />
        </Field>
        <Field label={t("finance.date")}>
          <Input type="date" value={d.spentOn} onChange={(e) => setD({ ...d, spentOn: e.target.value })} />
        </Field>
      </div>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await addExpenseAction(d);
            if (!r.ok) return setErr(r.error);
            setErr(null);
            setD({ ...d, description: "", amount: "", category: "" });
            router.refresh();
          })
        }
      >
        {t("finance.addExpense")}
      </Button>
    </div>
  );
}

export function RemoveExpense({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button className="text-danger underline" disabled={pending} onClick={() => start(async () => { await removeExpenseAction(id); router.refresh(); })}>
      {t("finance.remove")}
    </button>
  );
}

export function PixForm({ pixKey, pixHolder }: { pixKey: string; pixHolder: string }) {
  const [pending, start] = useTransition();
  const [d, setD] = useState({ pixKey, pixHolder });
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-3">
      {ok ? <Alert tone="ok">{t("finance.saved")}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("finance.pix")} hint={t("finance.pixHint")}>
          <Input value={d.pixKey} onChange={(e) => setD({ ...d, pixKey: e.target.value })} name="pixKey" />
        </Field>
        <Field label={t("finance.pixHolder")}>
          <Input value={d.pixHolder} onChange={(e) => setD({ ...d, pixHolder: e.target.value })} />
        </Field>
      </div>
      <Button disabled={pending} onClick={() => start(async () => setOk((await savePixAction(d)).ok))}>
        {t("common.save")}
      </Button>
    </div>
  );
}

export function ChargesOffToggle({ customerId, off }: { customerId: string; off: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" defaultChecked={off} disabled={pending} onChange={(e) => start(async () => { await setChargesOffAction(customerId, e.target.checked); router.refresh(); })} />
      {t("finance.chargesOffToggle")}
    </label>
  );
}
