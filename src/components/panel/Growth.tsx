"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Field, Input, cx } from "@/components/ui";
import { t } from "@/i18n";
import type { ActionResult } from "@/server/actions/agenda";
import {
  addCouponAction,
  addGalleryPhotoAction,
  addPackageAction,
  addPromotionAction,
  bulkPreviewAction,
  redeemLoyaltyAction,
  removeCouponAction,
  removeGalleryPhotoAction,
  removePromotionAction,
  saveLoyaltyAction,
  sendBulkAction,
  setReviewHiddenAction,
  consumePackageSessionAction,
} from "@/server/actions/growth";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message ?? t("growth.saved") } : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  const note = msg ? <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert> : null;
  return { run, pending, note };
}

const select = "block min-h-11 w-full rounded-2xl border border-line bg-surface px-3";

export function LoyaltyForm({ goal, reward }: { goal: number; reward: string }) {
  const { run, pending, note } = useRun();
  const [d, setD] = useState({ goal, reward });
  return (
    <div className="space-y-3">
      {note}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("growth.loyaltyGoal")}>
          <Input type="number" min={0} max={50} value={d.goal} onChange={(e) => setD({ ...d, goal: Number(e.target.value) })} />
        </Field>
        <Field label={t("growth.loyaltyReward")}>
          <Input value={d.reward} onChange={(e) => setD({ ...d, reward: e.target.value })} placeholder="1 corte grátis" />
        </Field>
      </div>
      <Button disabled={pending} onClick={() => run(() => saveLoyaltyAction(d))}>
        {t("common.save")}
      </Button>
    </div>
  );
}

export function CouponForm() {
  const { run, pending, note } = useRun();
  const blank = { code: "", percent: "", amount: "", validUntil: "", maxUses: "" };
  const [d, setD] = useState(blank);
  return (
    <div className="space-y-3 rounded-3xl border border-line p-4">
      {note}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Field label={t("growth.code")}>
          <Input value={d.code} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase() })} placeholder="VOLTA10" />
        </Field>
        <Field label={t("growth.percent")}>
          <Input inputMode="numeric" value={d.percent} onChange={(e) => setD({ ...d, percent: e.target.value })} />
        </Field>
        <Field label={t("growth.amount")}>
          <Input inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} />
        </Field>
        <Field label={t("growth.validUntil")}>
          <Input type="date" value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} />
        </Field>
        <Field label={t("growth.maxUses")}>
          <Input inputMode="numeric" value={d.maxUses} onChange={(e) => setD({ ...d, maxUses: e.target.value })} />
        </Field>
      </div>
      <Button disabled={pending} onClick={() => run(() => addCouponAction(d), () => setD(blank))}>
        {t("growth.add")}
      </Button>
    </div>
  );
}

export function RemoveButton({ kind, id }: { kind: "coupon" | "promo" | "photo"; id: string }) {
  const { run, pending } = useRun();
  const fn = kind === "coupon" ? removeCouponAction : kind === "promo" ? removePromotionAction : removeGalleryPhotoAction;
  return (
    <button className="text-sm text-danger underline" disabled={pending} onClick={() => run(() => fn(id))}>
      {t("growth.remove")}
    </button>
  );
}

export function PromoForm() {
  const { run, pending, note } = useRun();
  const [d, setD] = useState({ weekday: 2, from: "09:00", to: "12:00", percent: 15 });
  const days = t("stats.weekdays").split(",");
  return (
    <div className="space-y-3 rounded-3xl border border-line p-4">
      {note}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t("growth.weekday")}>
          <select className={select} value={d.weekday} onChange={(e) => setD({ ...d, weekday: Number(e.target.value) })}>
            {days.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("growth.percent")}>
          <Input type="number" min={1} max={90} value={d.percent} onChange={(e) => setD({ ...d, percent: Number(e.target.value) })} />
        </Field>
        <Field label={t("growth.from")}>
          <Input type="time" value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })} />
        </Field>
        <Field label={t("growth.to")}>
          <Input type="time" value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} />
        </Field>
      </div>
      <Button disabled={pending} onClick={() => run(() => addPromotionAction(d))}>
        {t("growth.add")}
      </Button>
    </div>
  );
}

export function BulkForm({ tags }: { tags: string[] }) {
  const { run, pending, note } = useRun();
  const [audience, setAudience] = useState<"all" | "missing" | "tag">("all");
  const [tag, setTag] = useState(tags[0] ?? "");
  const [text, setText] = useState("Oi, {cliente}! Temos horários livres esta semana na {negocio}. Agende: {agendar}");
  const [count, setCount] = useState<number | null>(null);
  const [counting, startCount] = useTransition();
  const preview = (a = audience, tg = tag) => startCount(async () => setCount(await bulkPreviewAction(a, tg)));
  return (
    <div className="space-y-3">
      {note}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("growth.bulkTitle")}>
          <select className={select} value={audience} onChange={(e) => { const a = e.target.value as typeof audience; setAudience(a); preview(a); }}>
            {(["all", "missing", "tag"] as const).map((a) => (
              <option key={a} value={a}>
                {t(`growth.audience.${a}`)}
              </option>
            ))}
          </select>
        </Field>
        {audience === "tag" ? (
          <Field label={t("growth.tag")}>
            <select className={select} value={tag} onChange={(e) => { setTag(e.target.value); preview(audience, e.target.value); }}>
              {tags.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
      <Field label={t("growth.text")}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} className="block w-full rounded-2xl border border-line bg-surface p-3" />
      </Field>
      <p className="text-sm text-muted">{counting ? t("common.loading") : count === null ? <button className="underline" onClick={() => preview()}>{t("growth.preview", { n: "?" })}</button> : t("growth.preview", { n: count })}</p>
      <Button disabled={pending} onClick={() => run(() => sendBulkAction({ audience, tag, text }))}>
        {t("growth.send")}
      </Button>
    </div>
  );
}

export function ReviewToggle({ id, hidden }: { id: string; hidden: boolean }) {
  const { run, pending } = useRun();
  return (
    <button className="text-sm underline" disabled={pending} onClick={() => run(() => setReviewHiddenAction(id, !hidden))}>
      {hidden ? t("growth.show") : t("growth.hide")}
    </button>
  );
}

export function GalleryUpload() {
  const { run, pending, note } = useRun();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        run(() => addGalleryPhotoAction(fd), () => form.reset());
      }}
    >
      {note}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("growth.upload")}>
          <input type="file" name="photo" accept="image/*" required className="block w-full text-sm" />
        </Field>
        <Field label={t("growth.caption")}>
          <Input name="caption" maxLength={120} />
        </Field>
      </div>
      <Button disabled={pending}>{t("growth.upload")}</Button>
    </form>
  );
}

export function RedeemButton({ customerId, label }: { customerId: string; label: string }) {
  const { run, pending, note } = useRun();
  return (
    <span className="space-y-2">
      {note}
      <Button variant="secondary" disabled={pending} onClick={() => run(() => redeemLoyaltyAction(customerId))}>
        {label}
      </Button>
    </span>
  );
}

export function PackageForm({ customerId }: { customerId: string }) {
  const { run, pending, note } = useRun();
  const blank = { customerId, name: "", kind: "package" as "package" | "monthly", sessions: 4, price: "", validUntil: "" };
  const [d, setD] = useState(blank);
  return (
    <div className="space-y-3 rounded-3xl border border-line p-4">
      {note}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="col-span-2">
          <Field label={t("growth.packageName")}>
            <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="4 cortes" />
          </Field>
        </div>
        <Field label={t("growth.packageKind.package")}>
          <select className={select} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as "package" })}>
            <option value="package">{t("growth.packageKind.package")}</option>
            <option value="monthly">{t("growth.packageKind.monthly")}</option>
          </select>
        </Field>
        <Field label={t("growth.sessions")}>
          <Input type="number" min={1} max={100} value={d.sessions} onChange={(e) => setD({ ...d, sessions: Number(e.target.value) })} />
        </Field>
        <Field label={t("growth.price")}>
          <Input inputMode="decimal" value={d.price} onChange={(e) => setD({ ...d, price: e.target.value })} />
        </Field>
        <Field label={t("growth.validUntil")}>
          <Input type="date" value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} />
        </Field>
      </div>
      <Button disabled={pending} onClick={() => run(() => addPackageAction(d), () => setD(blank))}>
        {t("growth.add")}
      </Button>
    </div>
  );
}

export function UseSessionButton({ packageId, customerId, disabled }: { packageId: string; customerId: string; disabled: boolean }) {
  const { run, pending } = useRun();
  return (
    <button className={cx("text-sm font-semibold underline", disabled && "opacity-50")} disabled={pending || disabled} onClick={() => run(() => consumePackageSessionAction(packageId, customerId))}>
      {t("growth.useSession")}
    </button>
  );
}
