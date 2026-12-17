import Link from "next/link";
import { Badge, Card, Input, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { formatInZone, formatMoney, localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { dateRange } from "@/lib/slots";
import { requireManagerPanel } from "@/server/context";
import { listAppointments } from "@/server/repo/appointments";
import { listProfessionals } from "@/server/repo/catalog";

export const metadata = { title: "Agendamentos" };

type SP = { de?: string; ate?: string; status?: string; pro?: string; q?: string };
const STATUSES = ["pending", "confirmed", "in_service", "completed", "cancelled", "no_show"] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const sel = "block min-h-11 w-full rounded-2xl border border-line bg-surface px-3";

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManagerPanel();
  const sp = await searchParams;
  const tz = tenant.timezone;
  const today = localDateKey(new Date(), tz);
  const from = sp.de && DATE.test(sp.de) ? sp.de : today;
  const plus30 = dateRange(today, 31).at(-1)!;
  const to = sp.ate && DATE.test(sp.ate) ? sp.ate : plus30;
  const [all, pros] = await Promise.all([
    listAppointments(tenant.id, { from: zonedDateTimeToUtc(from, 0, tz), to: zonedDateTimeToUtc(to, 1440, tz) }),
    listProfessionals(tenant.id),
  ]);
  const q = sp.q?.trim().toLowerCase();
  const list = all.filter(
    (a) =>
      (!sp.status || a.status === sp.status) &&
      (!sp.pro || a.professionalId === sp.pro) &&
      (!q || a.customerName.toLowerCase().includes(q) || a.customerPhone.includes(q.replace(/\D/g, "") || "§")),
  );
  const total = list.filter((a) => a.status !== "cancelled").reduce((s, a) => s + a.totalCents, 0);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.appointments")}</h1>
      <Card>
        <form className="grid gap-2 sm:grid-cols-6">
          <label className="text-xs text-muted sm:col-span-1">{t("list.from")}<Input type="date" name="de" defaultValue={from} /></label>
          <label className="text-xs text-muted sm:col-span-1">{t("list.to")}<Input type="date" name="ate" defaultValue={to} /></label>
          <label className="text-xs text-muted sm:col-span-1">{t("list.status")}
            <select name="status" defaultValue={sp.status ?? ""} className={sel}>
              <option value="">{t("list.all")}</option>
              {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted sm:col-span-1">{t("booking.professional")}
            <select name="pro" defaultValue={sp.pro ?? ""} className={sel}>
              <option value="">{t("list.all")}</option>
              {pros.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted sm:col-span-1">{t("agenda.searchCustomer")}<Input name="q" defaultValue={sp.q} /></label>
          <div className="flex items-end"><button className={buttonClass("primary", "w-full")} type="submit">{t("list.filter")}</button></div>
        </form>
      </Card>
      <p className="text-sm text-muted">{t("list.summary", { n: list.length, total: formatMoney(total) })}</p>
      <Card className="p-0">
        <ul className="divide-y divide-line" data-testid="appointment-list">
          {list.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-medium">
                  {formatInZone(a.startsAt, "EEE dd/MM HH:mm", tz)} · <Link className="underline" href={`/app/clientes/${a.customerId}`}>{a.customerName}</Link>
                </span>
                <span className="block truncate text-muted">{a.services.join(" + ")} · {a.professionalName} · {formatPhone(a.customerPhone)}</span>
              </span>
              <span className="shrink-0 text-right">
                <Badge tone={a.status === "completed" || a.status === "confirmed" ? "ok" : a.status === "pending" ? "warn" : a.status === "in_service" ? "neutral" : "danger"}>{t(`status.${a.status}`)}</Badge>
                <span className="block text-muted">{formatMoney(a.totalCents)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
