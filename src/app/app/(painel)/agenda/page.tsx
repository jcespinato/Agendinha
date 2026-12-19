import { addDays, addMonths, startOfMonth, startOfWeek } from "date-fns";
import { AgendaView, type AgendaAppt, type AgendaBlock } from "@/components/panel/AgendaView";
import { localDate } from "@/lib/slots";
import { inZone, localDateKey } from "@/lib/time";
import { requirePanel } from "@/server/context";
import { loadAgenda } from "@/server/repo/agenda";
import { listServices } from "@/server/repo/catalog";
import { listWaitlist } from "@/server/messaging";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone, waLink } from "@/lib/phone";

export const metadata = { title: "Agenda" };

type Props = { searchParams: Promise<{ d?: string; v?: string }> };
const VIEWS = ["dia", "semana", "mes"] as const;
type View = (typeof VIEWS)[number];

const parseDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};

export default async function AgendaPage({ searchParams }: Props) {
  const { tenant, role, session } = await requirePanel();
  const sp = await searchParams;
  const tz = tenant.timezone;
  const today = localDateKey(new Date(), tz);
  const date = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : today;
  const view: View = VIEWS.includes(sp.v as View) ? (sp.v as View) : "dia";

  const base = parseDate(date);
  const from = view === "dia" ? base : view === "semana" ? startOfWeek(base) : startOfWeek(startOfMonth(base));
  const to = view === "dia" ? addDays(base, 1) : view === "semana" ? addDays(from, 7) : addDays(from, 42);
  const [data, services] = await Promise.all([loadAgenda(tenant, localDate(from), localDate(to)), listServices(tenant.id, { onlyActive: true })]);

  // Profissional sem gestão vê só a própria coluna.
  if (role === "professional") {
    data.professionals = data.professionals.filter((x) => x.userId === session.user.id);
    const mine = new Set(data.professionals.map((x) => x.id));
    data.appointments = data.appointments.filter((a) => mine.has(a.professionalId));
  }
  const pos = (d: Date) => {
    const z = inZone(d, tz);
    return { date: localDateKey(d, tz), minute: z.getHours() * 60 + z.getMinutes() };
  };
  const appts: AgendaAppt[] = data.appointments.map((a) => {
    const s = pos(a.startsAt);
    const e = pos(a.endsAt);
    return {
      id: a.id,
      date: s.date,
      startMinute: s.minute,
      endMinute: e.date === s.date ? e.minute : 1440,
      status: a.status,
      origin: a.origin,
      paymentStatus: a.paymentStatus,
      totalCents: a.totalCents,
      notes: a.notes,
      professionalId: a.professionalId,
      customerId: a.customerId,
      customerName: a.customerName,
      customerPhone: a.customerPhone,
      services: a.services,
      serviceIds: a.serviceIds,
    };
  });
  const blocks: AgendaBlock[] = data.blocks.map((b) => {
    const s = pos(b.startsAt);
    const e = pos(b.endsAt);
    return { id: b.id, professionalId: b.professionalId, date: s.date, endDate: e.date, startMinute: s.minute, endMinute: e.minute, reason: b.reason };
  });

  const waiting = view === "dia" ? await listWaitlist(tenant.id, date) : [];

  return (
    <>
      <AgendaView
        view={view}
        date={date}
        today={today}
        rangeFrom={localDate(from)}
        days={view === "dia" ? 1 : view === "semana" ? 7 : 42}
        month={date.slice(0, 7)}
        prev={localDate(view === "dia" ? addDays(base, -1) : view === "semana" ? addDays(base, -7) : addMonths(base, -1))}
        next={localDate(view === "dia" ? addDays(base, 1) : view === "semana" ? addDays(base, 7) : addMonths(base, 1))}
        stepMinutes={tenant.slotStepMinutes}
        professionals={data.professionals}
        hours={data.hours}
        appointments={appts}
        blocks={blocks}
        services={services.map((s) => ({ id: s.id, name: s.name, durationMinutes: s.durationMinutes, priceCents: s.priceCents }))}
      />
      {waiting.length ? (
        <Card className="space-y-2" data-testid="waitlist">
          <h2 className="font-display text-lg font-semibold">{t("agenda.waitlistTitle", { n: waiting.length })}</h2>
          <p className="text-sm text-muted">{t("agenda.waitlistHint")}</p>
          <ul className="divide-y divide-line">
            {waiting.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate font-medium">{w.name}</span>
                <span className="flex shrink-0 items-center gap-3">
                  {w.notifiedAt ? <span className="text-xs text-ok">{t("agenda.waitlistNotified")}</span> : null}
                  <a href={waLink(w.phone)} target="_blank" rel="noopener" className="font-semibold text-accent-ink underline">
                    {formatPhone(w.phone)}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
