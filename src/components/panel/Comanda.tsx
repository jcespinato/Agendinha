"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Badge, Button, Card, Field, Input, cx } from "@/components/ui";
import { t } from "@/i18n";
import { centsToInput } from "@/lib/money";
import { formatMoney } from "@/lib/time";
import type { ActionResult } from "@/server/actions/agenda";
import { addProductAction, registerPaymentAction, removePaymentAction, removeProductLineAction, saveComandaAction } from "@/server/actions/finance";

type Method = "pix" | "cash" | "debit" | "credit" | "other";
const METHODS: Method[] = ["pix", "cash", "debit", "credit", "other"];

export type ComandaData = {
  id: string;
  status: string;
  paymentStatus: "unpaid" | "paid" | "partial" | "courtesy";
  items: { name: string; priceCents: number }[];
  products: { id: string; name: string; unitPriceCents: number; quantity: number }[];
  payments: { id: string; amountCents: number; method: Method; paidAtLabel: string; note: string | null }[];
  catalog: { id: string; name: string; priceCents: number; stock: number }[];
  totalCents: number;
  productsCents: number;
  discountCents: number;
  tipCents: number;
  paidCents: number;
  grand: number;
  balance: number;
  payDueDate: string | null;
  paymentNote: string | null;
  canRemovePayments: boolean;
};

const select = "block min-h-11 w-full rounded-2xl border border-line bg-surface px-3";

export function Comanda({ c }: { c: ComandaData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState(1);
  const [discount, setDiscount] = useState(c.discountCents ? centsToInput(c.discountCents) : "");
  const [tip, setTip] = useState(c.tipCents ? centsToInput(c.tipCents) : "");
  const [due, setDue] = useState(c.payDueDate ?? "");
  const [note, setNote] = useState(c.paymentNote ?? "");
  const [courtesy, setCourtesy] = useState(c.paymentStatus === "courtesy");
  const [amount, setAmount] = useState(c.balance ? centsToInput(c.balance) : "");
  const [method, setMethod] = useState<Method>("pix");
  const [payNote, setPayNote] = useState("");

  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });

  const cancelled = c.status === "cancelled";
  return (
    <div className="space-y-4" data-testid="comanda">
      {msg ? <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert> : null}
      <Card className="space-y-3">
        <h2 className="font-display text-lg font-semibold">{t("finance.services")}</h2>
        <ul className="divide-y divide-line text-sm">
          {c.items.map((i, n) => (
            <li key={n} className="flex justify-between py-2">
              <span>{i.name}</span>
              <span>{formatMoney(i.priceCents)}</span>
            </li>
          ))}
        </ul>
        <h2 className="pt-2 font-display text-lg font-semibold">{t("finance.products")}</h2>
        {c.products.length === 0 ? <p className="text-sm text-muted">{t("finance.noProducts")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {c.products.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {p.quantity}× {p.name}
              </span>
              <span className="flex items-center gap-3">
                {formatMoney(p.unitPriceCents * p.quantity)}
                {!cancelled ? (
                  <button className="text-danger underline" disabled={pending} onClick={() => run(() => removeProductLineAction(p.id))}>
                    {t("finance.remove")}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {!cancelled && c.catalog.length ? (
          <div className="flex items-end gap-2">
            <Field label={t("finance.addProduct")}>
              <select className={select} value={productId} onChange={(e) => setProductId(e.target.value)} data-testid="product-select">
                <option value="">{t("finance.chooseProduct")}</option>
                {c.catalog.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.stock < 1}>
                    {p.name} · {formatMoney(p.priceCents)} · {t("finance.inStock", { n: p.stock })}
                  </option>
                ))}
              </select>
            </Field>
            <div className="w-20">
              <Field label={t("finance.quantity")}>
                <Input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} />
              </Field>
            </div>
            <Button disabled={!productId || pending} onClick={() => run(() => addProductAction(c.id, productId, qty), () => setProductId(""))}>
              +
            </Button>
          </div>
        ) : null}
      </Card>

      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("finance.discount")}>
            <Input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label={t("finance.tip")}>
            <Input inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label={t("finance.dueDate")}>
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label={t("finance.note")}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={courtesy} onChange={(e) => setCourtesy(e.target.checked)} /> {t("finance.courtesy")}
        </label>
        <Button variant="secondary" disabled={pending || cancelled} onClick={() => run(() => saveComandaAction(c.id, { discount, tip, payDueDate: due, paymentNote: note, courtesy }))}>
          {t("finance.saveDetails")}
        </Button>
        <dl className="grid grid-cols-2 gap-1 border-t border-line pt-3 text-sm" data-testid="comanda-totals">
          <dt className="text-muted">{t("finance.services")}</dt>
          <dd className="text-right">{formatMoney(c.totalCents)}</dd>
          <dt className="text-muted">{t("finance.products")}</dt>
          <dd className="text-right">{formatMoney(c.productsCents)}</dd>
          <dt className="text-muted">{t("finance.discount")}</dt>
          <dd className="text-right">− {formatMoney(c.discountCents)}</dd>
          <dt className="text-muted">{t("finance.tip")}</dt>
          <dd className="text-right">{formatMoney(c.tipCents)}</dd>
          <dt className="font-semibold">{t("finance.total")}</dt>
          <dd className="text-right font-semibold">{formatMoney(c.grand)}</dd>
          <dt className="text-muted">{t("finance.paid")}</dt>
          <dd className="text-right">{formatMoney(c.paidCents)}</dd>
          <dt className="font-semibold">{t("finance.balance")}</dt>
          <dd className={cx("text-right font-semibold", c.balance > 0 && "text-danger")} data-testid="comanda-balance">
            {formatMoney(c.balance)}
          </dd>
        </dl>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{t("finance.payments")}</h2>
          <Badge tone={c.paymentStatus === "paid" || c.paymentStatus === "courtesy" ? "ok" : c.paymentStatus === "partial" ? "warn" : "danger"}>{t(`finance.payment.${c.paymentStatus}`)}</Badge>
        </div>
        {c.payments.length === 0 ? <p className="text-sm text-muted">{t("finance.noPayments")}</p> : null}
        <ul className="divide-y divide-line text-sm">
          {c.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {t(`finance.methods.${p.method}`)} · {p.paidAtLabel}
                {p.note ? ` · ${p.note}` : ""}
              </span>
              <span className="flex items-center gap-3">
                {formatMoney(p.amountCents)}
                {c.canRemovePayments ? (
                  <button className="text-danger underline" disabled={pending} onClick={() => run(() => removePaymentAction(p.id))}>
                    {t("finance.remove")}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {!cancelled && c.balance > 0 ? (
          <div className="space-y-3 rounded-3xl border border-line p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("finance.amount")}>
                <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount" />
              </Field>
              <Field label={t("finance.note")}>
                <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("finance.method")}>
              {METHODS.map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => setMethod(m)}
                  className={cx("min-h-11 rounded-full border px-4 text-sm", method === m ? "border-accent bg-accent text-accent-contrast" : "border-line")}
                >
                  {t(`finance.methods.${m}`)}
                </button>
              ))}
            </div>
            <Button className="w-full" disabled={pending} onClick={() => run(() => registerPaymentAction(c.id, amount, method, payNote), () => setPayNote(""))} data-testid="pay-submit">
              {t("finance.addPayment")}
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
