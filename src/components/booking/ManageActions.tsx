"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { downloadIcs } from "./device";

export function ManageActions(props: { slug: string; token: string; canChange: boolean; title: string; start: string; end: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/v1/public/${props.slug}/manage/${props.token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "cancel", reason: reason || null }),
    });
    setBusy(false);
    if (r.ok) {
      router.replace("?cancelado=1");
      router.refresh();
    }
    else setError((await r.json()).error?.message ?? t("booking.error"));
  }

  return (
    <div className="space-y-3">
      {error ? <p role="status" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p> : null}
      <Button variant="secondary" className="w-full" onClick={() => downloadIcs({ title: props.title, start: props.start, end: props.end, url: location.href })}>
        {t("manage.calendar")}
      </Button>
      {props.canChange ? (
        asking ? (
          <div className="space-y-3 rounded-3xl border border-danger/30 p-4">
            <Field label={t("manage.cancelReason")}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            </Field>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setAsking(false)}>{t("manage.keep")}</Button>
              <Button variant="danger" className="flex-1" disabled={busy} onClick={cancel} data-testid="confirm-cancel">
                {t("manage.cancelConfirm")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <a href="?remarcar=1" className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast" data-testid="reschedule">
              {t("manage.reschedule")}
            </a>
            <Button variant="danger" onClick={() => setAsking(true)} data-testid="cancel">
              {t("manage.cancel")}
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}
