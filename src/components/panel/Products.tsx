"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { PhotoInput } from "@/components/admin/PhotoInput";
import { Alert, Badge, Button, Card, Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { centsToInput } from "@/lib/money";
import { removeProductAction, saveProductAction } from "@/server/actions/finance";

export type ProductRow = { id: string; name: string; description: string | null; priceCents: number; costCents: number; stock: number; minStock: number; commissionBps: number; showInShop: boolean; active: boolean; photoUrl: string | null };

const blank = { id: null as string | null, name: "", description: "", price: "", cost: "", stock: 1, minStock: 0, commission: 0, showInShop: true, active: true };

export function ProductEditor({ p }: { p?: ProductRow }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [d, setD] = useState(
    p ? { id: p.id, name: p.name, description: p.description ?? "", price: centsToInput(p.priceCents), cost: centsToInput(p.costCents), stock: p.stock, minStock: p.minStock, commission: p.commissionBps / 100, showInShop: p.showInShop, active: p.active } : blank,
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const files = useRef<HTMLFormElement>(null);
  const [photoKey, setPhotoKey] = useState(0);
  const low = p && p.minStock > 0 && p.stock <= p.minStock;
  return (
    <Card className="space-y-3" >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">{p ? p.name : t("productsPage.new")}</h2>
        {low ? <Badge tone="warn">{t("productsPage.low")}</Badge> : null}
      </div>
      {msg ? <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert> : null}
      <form ref={files} key={photoKey} onSubmit={(e) => e.preventDefault()} className="space-y-2">
        <PhotoInput name="photo" label={t("productsPage.photo")} current={p?.photoUrl} round />
        {p?.photoUrl ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="removePhoto" /> {t("productsPage.removePhoto")}
          </label>
        ) : null}
      </form>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2">
          <Field label={t("productsPage.name")}>
            <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Field>
        </div>
        <Field label={t("productsPage.price")}>
          <Input inputMode="decimal" value={d.price} onChange={(e) => setD({ ...d, price: e.target.value })} />
        </Field>
        <Field label={t("productsPage.cost")}>
          <Input inputMode="decimal" value={d.cost} onChange={(e) => setD({ ...d, cost: e.target.value })} />
        </Field>
        <Field label={t("productsPage.stock")}>
          <Input type="number" min={0} value={d.stock} onChange={(e) => setD({ ...d, stock: Number(e.target.value) })} />
        </Field>
        <Field label={t("productsPage.minStock")}>
          <Input type="number" min={0} value={d.minStock} onChange={(e) => setD({ ...d, minStock: Number(e.target.value) })} />
        </Field>
        <Field label={t("productsPage.commission")}>
          <Input type="number" min={0} max={100} step="0.5" value={d.commission} onChange={(e) => setD({ ...d, commission: Number(e.target.value) })} />
        </Field>
        <div className="col-span-2 sm:col-span-4">
          <Field label={t("productsPage.description")}>
            <Input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={d.showInShop} onChange={(e) => setD({ ...d, showInShop: e.target.checked })} /> {t("productsPage.showInShop")}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> {t("productsPage.active")}
        </label>
      </div>
      <div className="flex gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveProductAction(d, files.current ? new FormData(files.current) : undefined);
              setMsg(r.ok ? { ok: true, text: r.message ?? "" } : { ok: false, text: r.error });
              if (r.ok) {
                if (!p) setD(blank);
                setPhotoKey((k) => k + 1);
                router.refresh();
              }
            })
          }
        >
          {p ? t("productsPage.save") : t("productsPage.add")}
        </Button>
        {p ? (
          <Button variant="danger" disabled={pending} onClick={() => start(async () => { await removeProductAction(p.id); router.refresh(); })}>
            {t("productsPage.remove")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
