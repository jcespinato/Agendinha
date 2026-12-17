"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type DragEvent } from "react";
import { Badge, Button, Card, Field, Input, buttonClass, cx } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone, waLink } from "@/lib/phone";
import { formatDuration, formatMoney } from "@/lib/time";
import {
  blockTimeAction,
  createManualAppointmentAction,
  panelSlotsAction,
  removeBlockAction,
  rescheduleAppointmentAction,
  searchCustomersAction,
  setAppointmentStatusAction,
  type ActionResult,
} from "@/server/actions/agenda";
import { receiveBalanceAction } from "@/server/actions/finance";

type Status = "pending" | "confirmed" | "in_service" | "completed" | "cancelled" | "no_show";
export type AgendaAppt = {
  id: string;
  date: string;
  startMinute: number;
  endMinute: number;
  status: Status;
  origin: string;
  paymentStatus: string;
  totalCents: number;
  notes: string | null;
  professionalId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  services: string[];
  serviceIds: string[];
};
export type AgendaBlock = { id: string; professionalId: string | null; date: string; endDate: string; startMinute: number; endMinute: number; reason: string | null };
type Pro = { id: string; name: string; photoUrl: string | null };
type Svc = { id: string; name: string; durationMinutes: number; priceCents: number };

type Props = {
  view: "dia" | "semana" | "mes";
  date: string;
  today: string;
  rangeFrom: string;
  days: number;
  month: string;
  prev: string;
  next: string;
  stepMinutes: number;
  professionals: Pro[];
  hours: { professionalId: string; weekday: number; start: number; end: number }[];
  appointments: AgendaAppt[];
  blocks: AgendaBlock[];
  services: Svc[];
};

const PPM = 1.4; // pixels por minuto na visão de dia
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMin = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + (m || 0);
};
const addDaysStr = (d: string, n: number) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
};
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const label = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...opts, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

const STATUS_STYLE: Record<Status, string> = {
  pending: "border-amber-400 bg-amber-50 dark:bg-amber-400/10",
  confirmed: "border-accent bg-accent-soft",
  in_service: "border-sky-500 bg-sky-50 dark:bg-sky-400/10",
  completed: "border-ok bg-ok/10",
  cancelled: "border-line bg-surface opacity-50 line-through",
  no_show: "border-danger bg-danger/10",
};

export function AgendaView(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<AgendaAppt | null>(null);
  const [dialog, setDialog] = useState<null | "new" | "block">(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);

  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setToast(r.error);
      else {
        setToast(null);
        after?.();
        router.refresh();
      }
    });

  const visible = p.appointments.filter((a) => showCancelled || a.status !== "cancelled");
  const href = (d: string, v = p.view) => `/app/agenda?d=${d}&v=${v}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link className={buttonClass("secondary", "px-3")} href={href(p.prev)} aria-label={t("agenda.prev")}>‹</Link>
          <Link className={buttonClass("secondary")} href={href(p.today)}>{t("agenda.today")}</Link>
          <Link className={buttonClass("secondary", "px-3")} href={href(p.next)} aria-label={t("agenda.next")}>›</Link>
          <h1 className="ml-2 font-display text-xl font-semibold first-letter:uppercase" data-testid="agenda-title">
            {p.view === "mes"
              ? label(`${p.month}-15`, { month: "long", year: "numeric" })
              : p.view === "semana"
                ? `${label(p.rangeFrom, { day: "numeric", month: "short" })} – ${label(addDaysStr(p.rangeFrom, 6), { day: "numeric", month: "short" })}`
                : label(p.date, { weekday: "long", day: "numeric", month: "long" })}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-muted">
          <span className="sr-only">{t("agenda.pickDate")}</span>
          <input
            type="date"
            value={p.date}
            onChange={(e) => e.target.value && router.push(href(e.target.value, "dia"))}
            className="min-h-11 rounded-full border border-line bg-surface px-3 text-foreground"
            data-testid="agenda-date"
            aria-label={t("agenda.pickDate")}
          />
        </label>
        <div className="flex gap-1 rounded-full border border-line bg-surface p-1" role="tablist">
          {(["dia", "semana", "mes"] as const).map((v) => (
            <Link key={v} role="tab" aria-selected={p.view === v} href={href(p.date, v)} className={cx("rounded-full px-3 py-1.5 text-sm font-medium", p.view === v ? "bg-accent text-accent-contrast" : "hover:bg-accent-soft")}>
              {t(`agenda.views.${v}`)}
            </Link>
          ))}
        </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setDialog("new")} data-testid="new-appointment">+ {t("agenda.new")}</Button>
        <Button variant="secondary" onClick={() => setDialog("block")}>{t("agenda.block")}</Button>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> {t("agenda.showCancelled")}
        </label>
      </div>

      {toast ? <p role="status" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">{toast}</p> : null}
      {pending ? <p className="text-sm text-muted">{t("agenda.saving")}</p> : null}

      {p.view === "dia" ? <DayList appointments={visible.filter((a) => a.date === p.date)} pros={p.professionals} onOpen={setOpen} /> : null}

      {p.view === "dia" ? (
        <DayGrid {...p} appointments={visible} onOpen={setOpen} onMove={(id, minute, proId) => run(() => rescheduleAppointmentAction(id, p.date, minute, proId))} onRemoveBlock={(id) => run(() => removeBlockAction(id))} />
      ) : p.view === "semana" ? (
        <WeekList {...p} appointments={visible} onOpen={setOpen} href={href} />
      ) : (
        <MonthGrid {...p} appointments={visible} href={href} />
      )}

      {open ? <Detail appt={open} pros={p.professionals} services={p.services} onClose={() => setOpen(null)} run={run} /> : null}
      {dialog === "new" ? <NewAppointment {...p} onClose={() => setDialog(null)} run={run} /> : null}
      {dialog === "block" ? <BlockDialog date={p.date} pros={p.professionals} onClose={() => setDialog(null)} run={run} /> : null}
    </div>
  );
}

function DayGrid(p: Props & { onOpen: (a: AgendaAppt) => void; onMove: (id: string, minute: number, proId: string) => void; onRemoveBlock: (id: string) => void }) {
  const wd = weekday(p.date);
  const dayHours = p.hours.filter((h) => h.weekday === wd);
  const appts = p.appointments.filter((a) => a.date === p.date);
  const startMin = Math.min(8 * 60, ...dayHours.map((h) => h.start), ...appts.map((a) => a.startMinute));
  const endMin = Math.max(19 * 60, ...dayHours.map((h) => h.end), ...appts.map((a) => a.endMinute));
  const from = Math.floor(startMin / 60) * 60;
  const to = Math.ceil(endMin / 60) * 60;
  const height = (to - from) * PPM;
  const [dragging, setDragging] = useState<string | null>(null);

  const drop = (e: DragEvent<HTMLDivElement>, proId: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = from + (e.clientY - rect.top) / PPM;
    const minute = Math.max(from, Math.round(raw / p.stepMinutes) * p.stepMinutes);
    setDragging(null);
    p.onMove(id, minute, proId);
  };

  return (
    <div className="overflow-x-auto rounded-3xl border border-line bg-surface" data-testid="day-grid">
      <div className="flex min-w-fit">
        <div className="sticky left-0 z-10 w-14 shrink-0 border-r border-line bg-surface">
          <div className="h-12 border-b border-line" />
          <div className="relative" style={{ height }}>
            {Array.from({ length: (to - from) / 60 + 1 }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-2 text-xs text-muted" style={{ top: i * 60 * PPM }}>
                {hhmm(from + i * 60)}
              </span>
            ))}
          </div>
        </div>
        {p.professionals.map((pro) => {
          const work = dayHours.filter((h) => h.professionalId === pro.id);
          const blocks = p.blocks.filter((b) => (b.professionalId === null || b.professionalId === pro.id) && b.date <= p.date && b.endDate >= p.date);
          return (
            <div key={pro.id} className="w-44 shrink-0 border-r border-line last:border-r-0 sm:w-auto sm:min-w-44 sm:flex-1">
              <div className="flex h-12 items-center gap-2 border-b border-line px-3 text-sm font-semibold">
                <span className="grid size-7 place-items-center rounded-full bg-accent-soft text-xs">{pro.name.charAt(0)}</span>
                <span className="truncate">{pro.name}</span>
              </div>
              <div
                className={cx("relative bg-[repeating-linear-gradient(to_bottom,transparent,transparent_83px,var(--color-line)_83px,var(--color-line)_84px)]", dragging && "outline-2 outline-accent/30")}
                style={{ height, backgroundColor: "color-mix(in oklab, var(--color-line) 35%, transparent)" }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, pro.id)}
                data-pro={pro.id}
              >
                {work.map((w, i) => (
                  <div key={i} className="absolute inset-x-0 bg-surface" style={{ top: (w.start - from) * PPM, height: (w.end - w.start) * PPM }} />
                ))}
                {blocks.map((b) => {
                  const s = b.date < p.date ? 0 : b.startMinute;
                  const e = b.endDate > p.date ? 1440 : b.endMinute;
                  const top = Math.max(0, (s - from) * PPM);
                  const h = Math.max(16, (Math.min(e, to) - Math.max(s, from)) * PPM);
                  return (
                    <div key={b.id} className="absolute inset-x-1 flex items-start justify-between rounded-xl bg-[repeating-linear-gradient(45deg,var(--color-line),var(--color-line)_6px,transparent_6px,transparent_12px)] p-1.5 text-xs text-muted" style={{ top, height: h }}>
                      <span className="truncate font-medium">{b.reason ?? t("agenda.blocked")}</span>
                      <button type="button" className="rounded-full bg-surface px-1.5" onClick={() => p.onRemoveBlock(b.id)} aria-label={t("agenda.removeBlock")}>×</button>
                    </div>
                  );
                })}
                {p.appointments
                  .filter((a) => a.date === p.date && a.professionalId === pro.id)
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      draggable={a.status !== "cancelled"}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", a.id);
                        setDragging(a.id);
                      }}
                      onDragEnd={() => setDragging(null)}
                      onClick={() => p.onOpen(a)}
                      data-testid="agenda-appt"
                      className={cx("absolute inset-x-1 overflow-hidden rounded-xl border-l-4 px-2 py-1 text-left text-xs shadow-sm", STATUS_STYLE[a.status])}
                      style={{ top: (a.startMinute - from) * PPM, height: Math.max(22, (a.endMinute - a.startMinute) * PPM - 2) }}
                    >
                      <span className="block font-semibold">
                        {hhmm(a.startMinute)} · {a.customerName}{a.paymentStatus === "paid" ? <span title={t("finance.paidIcon")}> 💲</span> : null}
                      </span>
                      <span className="block truncate text-muted">{a.services.join(" + ")}</span>
                    </button>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Lista simples do dia escolhido: hora, cliente e serviços (além da grade). */
function DayList({ appointments, pros, onOpen }: { appointments: AgendaAppt[]; pros: Props["professionals"]; onOpen: (a: AgendaAppt) => void }) {
  const list = [...appointments].sort((a, b) => a.startMinute - b.startMinute);
  const total = list.filter((a) => a.status !== "cancelled").reduce((s, a) => s + a.totalCents, 0);
  return (
    <div data-testid="day-list">
    <Card className="space-y-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{t("agenda.dayListTitle")}</h2>
        {list.length ? <p className="text-sm text-muted">{t("agenda.dayListCount", { n: list.length, total: formatMoney(total) })}</p> : null}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted">{t("agenda.dayListEmpty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onOpen(a)} className={cx("flex w-full items-center gap-3 py-2 text-left", a.status === "cancelled" && "opacity-50 line-through")}>
                <span className="w-14 shrink-0 font-semibold tabular-nums">{hhmm(a.startMinute)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.customerName}</span>
                  <span className="block truncate text-sm text-muted">
                    {a.services.join(" + ")}
                    {pros.length > 1 ? ` · ${pros.find((x) => x.id === a.professionalId)?.name ?? ""}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm tabular-nums">{formatMoney(a.totalCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </div>
  );
}

function WeekList(p: Props & { onOpen: (a: AgendaAppt) => void; href: (d: string, v?: Props["view"]) => string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-7" data-testid="week-grid">
      {Array.from({ length: 7 }, (_, i) => {
        const d = addDaysStr(p.rangeFrom, i);
        const list = p.appointments.filter((a) => a.date === d);
        return (
          <div key={d} className={cx("rounded-3xl border bg-surface p-3", d === p.today ? "border-accent" : "border-line")}>
            <Link href={p.href(d, "dia")} className="mb-2 block text-sm font-semibold first-letter:uppercase hover:underline">
              {label(d, { weekday: "short", day: "numeric" })}
            </Link>
            {list.length === 0 ? <p className="text-xs text-muted">{t("agenda.empty")}</p> : null}
            <ul className="space-y-1.5">
              {list.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => p.onOpen(a)} className={cx("w-full rounded-xl border-l-4 px-2 py-1 text-left text-xs", STATUS_STYLE[a.status])}>
                    <span className="font-semibold">{hhmm(a.startMinute)}</span> {a.customerName}{a.paymentStatus === "paid" ? <span title={t("finance.paidIcon")}> 💲</span> : null}
                    <span className="block truncate text-muted">{p.professionals.find((x) => x.id === a.professionalId)?.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function MonthGrid(p: Props & { href: (d: string, v?: Props["view"]) => string }) {
  return (
    <div className="rounded-3xl border border-line bg-surface p-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" data-testid="month-grid">
        {Array.from({ length: 42 }, (_, i) => {
          const d = addDaysStr(p.rangeFrom, i);
          const count = p.appointments.filter((a) => a.date === d && a.status !== "cancelled").length;
          const inMonth = d.startsWith(p.month);
          return (
            <Link key={d} href={p.href(d, "dia")} className={cx("flex aspect-square flex-col items-center justify-center rounded-2xl text-sm hover:bg-accent-soft sm:aspect-auto sm:h-20", !inMonth && "opacity-40", d === p.today && "ring-2 ring-accent")}>
              <span className="font-medium">{Number(d.slice(8))}</span>
              {count ? <span className="mt-0.5 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-contrast">{count}</span> : null}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-accent-soft" onClick={onClose} aria-label={t("common.close")}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

type Run = (fn: () => Promise<ActionResult>, after?: () => void) => void;

function Detail({ appt, pros, onClose, run }: { appt: AgendaAppt; pros: Pro[]; services: Svc[]; onClose: () => void; run: Run }) {
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(appt.date);
  const [pro, setPro] = useState(appt.professionalId);
  const [slots, setSlots] = useState<{ minute: number }[] | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const actions: { status: Status; key: "confirm" | "start" | "complete" | "noShow" | "cancel"; variant?: "secondary" | "danger" }[] = [
    { status: "confirmed", key: "confirm" },
    { status: "in_service", key: "start" },
    { status: "completed", key: "complete" },
    { status: "no_show", key: "noShow", variant: "danger" },
    { status: "cancelled", key: "cancel", variant: "danger" },
  ];
  const loadSlots = async (d: string, pr: string) => {
    setSlots(null);
    setMinute(null);
    setSlots(await panelSlotsAction(appt.serviceIds, pr, d, appt.id));
  };
  return (
    <Sheet title={`${hhmm(appt.startMinute)} · ${appt.customerName}`} onClose={onClose}>
      <div className="space-y-4 text-sm" data-testid="appt-detail">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={appt.status === "cancelled" || appt.status === "no_show" ? "danger" : appt.status === "pending" ? "warn" : "ok"}>{t(`status.${appt.status}`)}</Badge>
          <span className="text-muted first-letter:uppercase">{label(appt.date, { weekday: "long", day: "numeric", month: "long" })}</span>
          <span className="text-muted">
            {hhmm(appt.startMinute)}–{hhmm(appt.endMinute)}
          </span>
        </div>
        <p>
          {appt.services.join(" + ")} · {pros.find((x) => x.id === appt.professionalId)?.name} · <strong>{formatMoney(appt.totalCents)}</strong>
        </p>
        {appt.notes ? <p className="rounded-2xl bg-accent-soft px-3 py-2">{appt.notes}</p> : null}
        {appt.status !== "cancelled" ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="appt-payment">
            <Badge tone={appt.paymentStatus === "paid" || appt.paymentStatus === "courtesy" ? "ok" : appt.paymentStatus === "partial" ? "warn" : "neutral"}>
              {t(`finance.payment.${appt.paymentStatus as "unpaid" | "paid" | "partial" | "courtesy"}`)}
            </Badge>
            <Link className="font-semibold text-accent-ink underline" href={`/app/atendimento/${appt.id}`}>
              {t("finance.openComanda")}
            </Link>
          </div>
        ) : null}
        {appt.status === "completed" && (appt.paymentStatus === "unpaid" || appt.paymentStatus === "partial") ? (
          <div className="space-y-2 rounded-3xl border border-accent/40 bg-accent-soft p-3">
            <p className="font-semibold">{t("finance.received")}</p>
            <div className="flex flex-wrap gap-2">
              {(["pix", "cash", "debit", "credit"] as const).map((m) => (
                <Button key={m} variant="secondary" onClick={() => run(() => receiveBalanceAction(appt.id, m), onClose)} data-testid={`receive-${m}`}>
                  {t(`finance.methods.${m}`)}
                </Button>
              ))}
              <Link className={buttonClass("ghost")} href={`/app/atendimento/${appt.id}`}>
                {t("finance.otherOrLater")}
              </Link>
            </div>
          </div>
        ) : null}
        <p className="flex flex-wrap gap-2">
          <a className={buttonClass("secondary")} href={waLink(appt.customerPhone)} target="_blank" rel="noopener">WhatsApp {formatPhone(appt.customerPhone)}</a>
          <Link className={buttonClass("ghost")} href={`/app/clientes/${appt.customerId}`}>{t("agenda.customerCard")}</Link>
        </p>
        <div className="flex flex-wrap gap-2">
          {actions
            .filter((a) => a.status !== appt.status)
            .map((a) => (
              <Button key={a.status} variant={a.variant ?? "secondary"} onClick={() => run(() => setAppointmentStatusAction(appt.id, a.status), onClose)} data-testid={`status-${a.status}`}>
                {t(`agenda.actions.${a.key}`)}
              </Button>
            ))}
          {appt.status !== "cancelled" ? (
            <Button
              onClick={() => {
                setMoving(true);
                void loadSlots(date, pro);
              }}
            >
              {t("agenda.actions.move")}
            </Button>
          ) : null}
        </div>
        {moving ? (
          <div className="space-y-3 rounded-3xl border border-line p-4">
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("agenda.date")}>
                <Input type="date" value={date} onChange={(e) => { setDate(e.target.value); void loadSlots(e.target.value, pro); }} />
              </Field>
              <Field label={t("booking.professional")}>
                <select className="block min-h-11 w-full rounded-2xl border border-line bg-surface px-3" value={pro} onChange={(e) => { setPro(e.target.value); void loadSlots(date, e.target.value); }}>
                  {pros.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </Field>
            </div>
            <SlotPicker slots={slots} minute={minute} onPick={setMinute} />
            <Button className="w-full" disabled={minute === null} onClick={() => run(() => rescheduleAppointmentAction(appt.id, date, minute!, pro), onClose)}>
              {t("agenda.actions.saveMove")}
            </Button>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function SlotPicker({ slots, minute, onPick }: { slots: { minute: number }[] | null; minute: number | null; onPick: (m: number) => void }) {
  if (slots === null) return <p className="text-sm text-muted">{t("booking.loading")}</p>;
  if (slots.length === 0) return <p className="text-sm text-muted">{t("agenda.noSlots")}</p>;
  return (
    <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto" data-testid="panel-slots">
      {slots.map((s) => (
        <button key={s.minute} type="button" onClick={() => onPick(s.minute)} aria-pressed={minute === s.minute} className={cx("min-h-10 rounded-xl border text-sm font-medium", minute === s.minute ? "border-accent bg-accent text-accent-contrast" : "border-line")}>
          {hhmm(s.minute)}
        </button>
      ))}
    </div>
  );
}

function NewAppointment(p: Props & { onClose: () => void; run: Run }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; phone: string }[]>([]);
  const [customer, setCustomer] = useState<{ id: string; name: string; phone: string } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [pro, setPro] = useState<string>(p.professionals[0]?.id ?? "");
  const [date, setDate] = useState(p.date);
  const [slots, setSlots] = useState<{ minute: number }[] | null>([]);
  const [minute, setMinute] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [fit, setFit] = useState(false);
  const [fitTime, setFitTime] = useState("12:00");
  const total = useMemo(() => p.services.filter((s) => serviceIds.includes(s.id)), [p.services, serviceIds]);
  const fitMinute = /^\d{2}:\d{2}$/.test(fitTime) ? Number(fitTime.slice(0, 2)) * 60 + Number(fitTime.slice(3)) : null;
  const fitDuration = total.reduce((s, x) => s + x.durationMinutes, 0);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const outside =
    fit && fitMinute !== null && !p.hours.some((h) => h.professionalId === pro && h.weekday === weekday && fitMinute >= h.start && fitMinute + fitDuration <= h.end);
  const chosen = fit ? fitMinute : minute;

  const refresh = async (ids: string[], pr: string, d: string) => {
    setMinute(null);
    if (!ids.length) return setSlots([]);
    setSlots(null);
    setSlots(await panelSlotsAction(ids, pr || null, d));
  };
  const search = async (v: string) => {
    setQ(v);
    setFound(v.trim().length >= 2 ? await searchCustomersAction(v) : []);
  };

  return (
    <Sheet title={t("agenda.new")} onClose={p.onClose}>
      <div className="space-y-4">
        {customer ? (
          <p className="flex items-center justify-between rounded-2xl bg-accent-soft px-4 py-3 text-sm">
            <span><strong>{customer.name}</strong> · {formatPhone(customer.phone)}</span>
            <button type="button" className="underline" onClick={() => setCustomer(null)}>{t("agenda.change")}</button>
          </p>
        ) : (
          <div className="space-y-2">
            <Field label={t("agenda.searchCustomer")}>
              <Input value={q} onChange={(e) => void search(e.target.value)} placeholder={t("agenda.searchHint")} />
            </Field>
            {found.length ? (
              <ul className="divide-y divide-line rounded-2xl border border-line">
                {found.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="w-full px-4 py-2 text-left text-sm hover:bg-accent-soft" onClick={() => setCustomer(c)}>
                      {c.name} · <span className="text-muted">{formatPhone(c.phone)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-muted">{t("agenda.orNew")}</p>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("agenda.customerName")}>
                <Input name="new-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("agenda.customerName")} />
              </Field>
              <Field label="WhatsApp">
                <Input name="new-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 98765-4321" />
              </Field>
            </div>
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("public.services")}</legend>
          <div className="flex flex-wrap gap-2">
            {p.services.map((s) => {
              const on = serviceIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const ids = on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id];
                    setServiceIds(ids);
                    void refresh(ids, pro, date);
                  }}
                  className={cx("min-h-10 rounded-full border px-3 text-sm", on ? "border-accent bg-accent text-accent-contrast" : "border-line")}
                >
                  {s.name} · {formatDuration(s.durationMinutes)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-2">
          <Field label={t("agenda.date")}>
            <Input type="date" value={date} onChange={(e) => { setDate(e.target.value); void refresh(serviceIds, pro, e.target.value); }} />
          </Field>
          <Field label={t("booking.professional")}>
            <select className="block min-h-11 w-full rounded-2xl border border-line bg-surface px-3" value={pro} onChange={(e) => { setPro(e.target.value); void refresh(serviceIds, e.target.value, date); }}>
              {p.professionals.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={fit} onChange={(e) => setFit(e.target.checked)} data-testid="fit-toggle" />
          <span>
            <strong>{t("growth.fit")}</strong>
            <span className="block text-muted">{t("growth.fitHint")}</span>
          </span>
        </label>
        {fit ? (
          <div className="space-y-2">
            <Field label={t("growth.fitTime")}>
              <Input type="time" step={300} value={fitTime} onChange={(e) => setFitTime(e.target.value)} data-testid="fit-time" />
            </Field>
            {outside ? <p className="rounded-2xl bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-400/15 dark:text-amber-200">{t("growth.fitOutside")}</p> : null}
          </div>
        ) : serviceIds.length ? (
          <SlotPicker slots={slots} minute={minute} onPick={setMinute} />
        ) : null}
        <Field label={t("booking.notes")}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button
          className="w-full"
          disabled={chosen === null || serviceIds.length === 0}
          data-testid="save-appointment"
          onClick={() =>
            p.run(
              () => createManualAppointmentAction({ customerId: customer?.id ?? null, name, phone, serviceIds, professionalId: pro || null, date, minute: chosen!, notes: notes || null, fit }),
              p.onClose,
            )
          }
        >
          {t("agenda.save")} {total.length ? `· ${formatMoney(total.reduce((s, x) => s + x.priceCents, 0))}` : ""}
        </Button>
      </div>
    </Sheet>
  );
}

function BlockDialog({ date, pros, onClose, run }: { date: string; pros: Pro[]; onClose: () => void; run: Run }) {
  const [pro, setPro] = useState<string>("");
  const [d, setD] = useState(date);
  const [allDay, setAllDay] = useState(false);
  const [startT, setStartT] = useState("12:00");
  const [endT, setEndT] = useState("13:00");
  const [reason, setReason] = useState("");
  return (
    <Sheet title={t("agenda.block")} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t("booking.professional")}>
          <select className="block min-h-11 w-full rounded-2xl border border-line bg-surface px-3" value={pro} onChange={(e) => setPro(e.target.value)}>
            <option value="">{t("agenda.allTeam")}</option>
            {pros.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label={t("agenda.date")}>
          <Input type="date" value={d} onChange={(e) => setD(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> {t("agenda.allDay")}
        </label>
        {!allDay ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("agenda.from")}><Input type="time" step={900} value={startT} onChange={(e) => setStartT(e.target.value)} /></Field>
            <Field label={t("agenda.to")}><Input type="time" step={900} value={endT} onChange={(e) => setEndT(e.target.value)} /></Field>
          </div>
        ) : null}
        <Field label={t("agenda.reason")}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("agenda.reasonHint")} />
        </Field>
        <Button className="w-full" onClick={() => run(() => blockTimeAction({ professionalId: pro || null, date: d, startMinute: toMin(startT), endMinute: toMin(endT), allDay, reason: reason || null }), onClose)}>
          {t("agenda.saveBlock")}
        </Button>
      </div>
    </Sheet>
  );
}
