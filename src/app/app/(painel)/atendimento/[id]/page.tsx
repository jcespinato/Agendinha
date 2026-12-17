import Link from "next/link";
import { notFound } from "next/navigation";
import { Comanda } from "@/components/panel/Comanda";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { requirePanel } from "@/server/context";
import { loadComanda } from "@/server/finance";

export const metadata = { title: "Comanda" };

export default async function ComandaPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, role } = await requirePanel();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await loadComanda(tenant, id);
  if (!c) notFound();
  const tz = tenant.timezone;
  return (
    <div className="space-y-6">
      <Link href="/app/agenda" className="text-sm text-accent-ink underline">
        ← {t("panel.nav.agenda")}
      </Link>
      <div>
        <h1 className="font-display text-2xl font-semibold">
          {t("finance.comanda")} · {c.customerName}
        </h1>
        <p className="text-sm text-muted first-letter:uppercase">
          {formatInZone(c.startsAt, "EEEE, dd/MM 'às' HH:mm", tz)} · {c.professionalName} · {t(`status.${c.status}`)}
        </p>
      </div>
      <Comanda
        c={{
          id: c.id,
          status: c.status,
          paymentStatus: c.paymentStatus,
          items: c.items,
          products: c.products,
          payments: c.payments.map((p) => ({ id: p.id, amountCents: p.amountCents, method: p.method, note: p.note, paidAtLabel: formatInZone(p.paidAt, "dd/MM HH:mm", tz) })),
          catalog: c.catalog,
          totalCents: c.totalCents,
          productsCents: c.productsCents,
          discountCents: c.discountCents,
          tipCents: c.tipCents,
          paidCents: c.paidCents,
          grand: c.grand,
          balance: c.balance,
          payDueDate: c.payDueDate,
          paymentNote: c.paymentNote,
          canRemovePayments: role !== "professional",
        }}
      />
    </div>
  );
}
