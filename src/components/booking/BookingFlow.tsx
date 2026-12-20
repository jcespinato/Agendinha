"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Field, Input, cx } from "@/components/ui";
import { t } from "@/i18n";
import { waLink } from "@/lib/phone";
import { formatDuration, formatMoney } from "@/lib/time";
import { useRegistered } from "./CustomerGate";
import { downloadIcs, rememberBooking } from "./device";

export type FlowService = {
  id: string;
  name: string;
  description: string | null;
  photoUrl: string | null;
  durationMinutes: number;
  priceCents: number;
  categoryName: string | null;
};
export type FlowProfessional = { id: string; name: string; photoUrl: string | null; serviceIds: string[]; hours?: string[] };

type Props = {
  slug: string;
  businessName: string;
  /** WhatsApp do estabelecimento: depois de marcar, o cliente avisa com a mensagem pronta. */
  businessWhatsapp?: string | null;
  timezone: string;
  allowMultiple: boolean;
  services: FlowService[];
  professionals: FlowProfessional[];
  /** Remarcação: serviços fixos, termina chamando a API do link do cliente. */
  reschedule?: { token: string; serviceIds: string[]; professionalId: string };
};

type DayStatus = "free" | "short_only" | "full" | "closed";
type Slot = { minute: number; startsAt: string; professionalIds: string[] };
type Done = {
  status: "pending" | "confirmed";
  startsAt: string;
  endsAt: string;
  professionalName: string;
  services: { name: string; priceCents: number }[];
  totalCents: number;
  discountCents?: number;
  manageUrl: string | null;
};

/** Ordem do cliente: serviço, dia, horário e confirmação (remarcar começa no dia). */
const STEPS = ["service", "date", "time", "confirm"] as const;

function todayIn(tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const longDate = (date: string) =>
  new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}

export function BookingFlow(props: Props) {
  const { slug, timezone, services, professionals, reschedule } = props;
  const today = useMemo(() => todayIn(timezone), [timezone]);
  const { who, reset } = useRegistered();
  const [step, setStep] = useState(reschedule ? 1 : 0);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [calendar, setCalendar] = useState<Record<string, DayStatus>>({});
  const [date, setDate] = useState<string | null>(null);
  const [serviceIds, setServiceIds] = useState<string[]>(reschedule?.serviceIds ?? []);
  const [pro, setPro] = useState<string>(reschedule?.professionalId ?? "any");
  /** Com mais de um profissional, o primeiro passo depois do cadastro é escolher pela foto. */
  const hasPicker = professionals.length > 1 && !reschedule;
  const [picking, setPicking] = useState(hasPicker);
  const [peek, setPeek] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const [name, setName] = useState(who?.name ?? "");
  const [coupon, setCoupon] = useState("");
  const site = useRef<HTMLInputElement>(null);
  const [phone, setPhone] = useState(who?.phone ?? "");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(!!who);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<Slot[]>([]);
  const [done, setDone] = useState<Done | null>(null);
  const idem = useRef<string>("");
  const top = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    idem.current = crypto.randomUUID();
  }, []);

  /** Preenche nome e WhatsApp usados da última vez neste aparelho. */
  function prefill() {
    try {
      const saved = JSON.parse(localStorage.getItem("agd-cliente") ?? "null") as { name?: string; phone?: string } | null;
      if (saved?.name && !name) setName(saved.name);
      if (saved?.phone && !phone) setPhone(saved.phone);
    } catch {}
  }

  const svcQuery = serviceIds.length ? `&services=${serviceIds.join(",")}` : "";
  const proQuery = pro !== "any" ? `&pro=${pro}` : "";

  // Passo 2: situação dos dias do mês para o serviço escolhido
  useEffect(() => {
    if (step !== 1 || !svcQuery) return;
    const [y, m] = month.split("-").map(Number);
    const first = `${month}-01`;
    const from = first < today ? today : first;
    const days = daysInMonth(y, m) - Number(from.slice(8)) + 1;
    let alive = true;
    getJson<{ days: { date: string; status: DayStatus }[] }>(`/api/v1/public/${slug}/calendar?from=${from}&days=${days}${svcQuery}${proQuery}`)
      .then((r) => alive && setCalendar((c) => ({ ...c, ...Object.fromEntries(r.days.map((d) => [d.date, d.status])) })))
      .catch(() => alive && setError(t("booking.error")));
    return () => {
      alive = false;
    };
  }, [step, month, slug, today, svcQuery, proQuery]);

  const loadSlots = useCallback(async (forDate?: string) => {
    const day = forDate ?? date;
    if (!day || serviceIds.length === 0) return;
    setSlots(null);
    try {
      const r = await getJson<{ slots: Slot[] }>(`/api/v1/public/${slug}/slots?date=${day}&services=${serviceIds.join(",")}&pro=${pro}`);
      setSlots(r.slots);
    } catch {
      setSlots([]);
      setError(t("booking.error"));
    }
  }, [date, serviceIds, pro, slug]);

  const go = (n: number) => {
    setError(null);
    if (n === 1) setCalendar({});
    setStep(n);
    if (n === 3 && !who) prefill();
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const chosen = services.filter((s) => serviceIds.includes(s.id));
  const total = chosen.reduce((s, x) => s + x.priceCents, 0);
  const duration = chosen.reduce((s, x) => s + x.durationMinutes, 0);
  const chosenPro = professionals.find((p) => p.id === pro);
  const peekPro = professionals.find((p) => p.id === peek);
  const visibleServices = chosenPro ? services.filter((s) => chosenPro.serviceIds.includes(s.id)) : services;

  function pickPro(id: string) {
    setPro(id);
    setPicking(false);
    setMinute(null);
    // Mantém só os serviços que esse profissional faz.
    const p = professionals.find((x) => x.id === id);
    if (p) setServiceIds((cur) => cur.filter((sid) => p.serviceIds.includes(sid)));
    setError(null);
    setStep(0);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleService(id: string) {
    setMinute(null);
    setServiceIds((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return props.allowMultiple ? [...cur, id] : [id];
    });
  }

  const [waitDone, setWaitDone] = useState(false);
  async function joinWait() {
    if (!date) return;
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/v1/public/${slug}/waitlist`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ serviceIds, professionalId: pro === "any" ? null : pro, date, name, phone, consent: true }),
    });
    setBusy(false);
    if (r.ok) setWaitDone(true);
    else setError((await r.json()).error?.message ?? t("booking.error"));
  }

  async function submit() {
    if (!date || minute === null) return;
    setBusy(true);
    setError(null);
    setFieldErrors({});
    setSuggestions([]);
    try {
      const url = reschedule ? `/api/v1/public/${slug}/manage/${reschedule.token}` : `/api/v1/public/${slug}/bookings`;
      const body = reschedule
        ? { action: "reschedule", date, minute }
        : { serviceIds, professionalId: pro === "any" ? null : pro, date, minute, name, phone, consent, notes: notes || null, idempotencyKey: idem.current, couponCode: coupon.trim() || null, ...(site.current?.value ? { site: site.current.value } : {}) };
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = await r.json();
      if (!r.ok) {
        const e = json.error ?? {};
        if (e.code === "validation_error" && Array.isArray(e.details)) {
          const fe: Record<string, string> = {};
          for (const i of e.details as { path: string[]; message: string }[]) fe[i.path[0]] = i.message;
          setFieldErrors(fe);
          setError(t("common.checkFields"));
        } else if (e.code === "slot_unavailable") {
          setError(t("booking.taken"));
          setSuggestions(e.details?.suggestions ?? []);
          void loadSlots();
        } else setError(e.message ?? t("booking.error"));
        return;
      }
      if (reschedule) {
        router.push(`/${slug}/meu-horario/${reschedule.token}?remarcado=1`);
        router.refresh();
        return;
      }
      localStorage.setItem("agd-cliente", JSON.stringify({ name, phone }));
      rememberBooking({ slug, business: props.businessName, url: json.manageUrl, startsAt: json.startsAt, services: json.services.map((s: { name: string }) => s.name) });
      setDone(json);
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      setError(t("booking.error"));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const when = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(done.startsAt));
    return (
      <div ref={top} className="scroll-mt-4 space-y-4" data-testid="booking-done">
        <Card className="space-y-3 text-center">
          <p aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-2xl text-accent-contrast">✓</p>
          <h2 className="font-display text-2xl font-semibold">{done.status === "pending" ? t("booking.pendingTitle") : t("booking.successTitle")}</h2>
          <p className="font-medium first-letter:uppercase">{when}</p>
          <p className="text-sm text-muted">
            {done.services.map((s) => s.name).join(" + ")} · {t("booking.with", { nome: done.professionalName })} · {formatMoney(done.totalCents - (done.discountCents ?? 0))}
            {done.discountCents ? ` (${t("booking.discount", { valor: formatMoney(done.discountCents) })})` : ""}
          </p>
          <p className="text-sm text-muted">{done.status === "pending" ? t("booking.pendingText") : t("booking.successText")}</p>
        </Card>
        <div className="grid gap-2">
          {props.businessWhatsapp ? (
            <a
              href={waLink(
                props.businessWhatsapp,
                t(done.status === "pending" ? "booking.notifyTextPending" : "booking.notifyText", {
                  nome: name.trim() || who?.name || "",
                  servicos: done.services.map((s) => s.name).join(" + "),
                  profissional: done.professionalName,
                  quando: when,
                }),
              )}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25d366] px-5 text-sm font-semibold text-[#0b2e17]"
              data-testid="notify-business"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.4.5-.3.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.1z"/></svg>
              {t("booking.notifyBusiness", { negocio: props.businessName })}
            </a>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => downloadIcs({ title: `${done.services.map((s) => s.name).join(" + ")} · ${props.businessName}`, start: done.startsAt, end: done.endsAt, url: done.manageUrl ? location.origin + done.manageUrl : undefined })}
          >
            {t("booking.addCalendar")}
          </Button>
          {done.manageUrl ? (
            <a href={done.manageUrl} className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast" data-testid="manage-link">
              {t("booking.manage")}
            </a>
          ) : null}
          <Button variant="ghost" onClick={() => location.reload()}>
            {t("booking.bookAnother")}
          </Button>
        </div>
      </div>
    );
  }

  const [y, m] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
  const shiftMonth = (d: number) => {
    const nd = new Date(Date.UTC(y, m - 1 + d, 1));
    setMonth(nd.toISOString().slice(0, 7));
  };
  const flowSteps = reschedule ? [1, 2, 3] : [0, 1, 2, 3];
  const totalSteps = flowSteps.length + (hasPicker ? 1 : 0);
  const stepNo = picking ? 1 : flowSteps.indexOf(step) + 1 + (hasPicker ? 1 : 0);
  const stepName = picking ? t("public.steps.pro") : t(`public.steps.${STEPS[step]}`);

  return (
    <section ref={top} className="scroll-mt-4 space-y-4" aria-live="polite">
      <div>
        <p className="text-sm text-muted">{t("public.step", { n: stepNo, total: totalSteps, nome: stepName })}</p>
        <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${totalSteps}, 1fr)` }} aria-hidden>
          {Array.from({ length: totalSteps }, (_, i) => (
            <span key={i} className={cx("h-1.5 rounded-full", i < stepNo ? "bg-accent" : "bg-line")} />
          ))}
        </div>
      </div>

      {error ? (
        <p role="status" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger" data-testid="booking-error">
          {error}
        </p>
      ) : null}

      {picking ? (
        <div className="space-y-4" data-testid="pro-picker">
          <div>
            <h2 className="font-display text-xl font-semibold">{t("booking.choosePro")}</h2>
            <p className="text-sm text-muted">{t("booking.choosePro2")}</p>
          </div>
          <ul className="grid grid-cols-3 gap-2">
            {professionals.map((p) => {
              const open = peek === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-expanded={open}
                    data-testid="pro-card"
                    onClick={() => setPeek(open ? null : p.id)}
                    className={cx("flex w-full flex-col items-center gap-2 rounded-3xl border bg-surface p-2.5 text-center transition", open ? "border-accent ring-2 ring-accent/30" : "border-line")}
                  >
                    {p.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photoUrl} alt="" className="aspect-square w-full max-w-28 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="grid aspect-square w-full max-w-28 place-items-center rounded-full bg-accent-soft font-display text-2xl text-accent-ink">
                        {p.name.split(" ").map((w) => w.charAt(0)).slice(0, 2).join("")}
                      </span>
                    )}
                    <span className="text-sm font-semibold leading-tight">{p.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {peekPro ? (
            <div data-testid="pro-hours">
              <Card className="space-y-3">
                <h3 className="font-semibold">{t("booking.proHours", { nome: peekPro.name })}</h3>
                {peekPro.hours?.length ? (
                  <ul className="space-y-1 text-sm">
                    {peekPro.hours.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">{t("booking.proNoHours")}</p>
                )}
                <Button className="w-full" onClick={() => pickPro(peekPro.id)} data-testid="pro-continue">
                  {t("booking.continueWith", { nome: peekPro.name.split(" ")[0] })}
                </Button>
              </Card>
            </div>
          ) : null}
          <button type="button" className="w-full text-center text-sm text-accent-ink underline" onClick={() => pickPro("any")} data-testid="pro-any">
            {t("booking.anyProfessionalHint")}
          </button>
        </div>
      ) : null}

      {!picking && step === 0 ? (
        <div className="space-y-4">
          {hasPicker ? (
            <p className="text-sm" data-testid="pro-chosen">
              <span className="font-medium">{chosenPro ? chosenPro.name : t("booking.anyProfessional")}</span> ·{" "}
              <button type="button" className="text-accent-ink underline" onClick={() => setPicking(true)}>
                {t("booking.changePro")}
              </button>
            </p>
          ) : null}
          <h2 className="font-display text-xl font-semibold">{props.allowMultiple ? t("booking.chooseServicesMulti") : t("booking.chooseServices")}</h2>
          <ul className="space-y-2" data-testid="flow-services">
            {visibleServices.map((s) => {
              const sel = serviceIds.includes(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-pressed={sel}
                    onClick={() => toggleService(s.id)}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-3xl border bg-surface p-3 text-left transition",
                      sel ? "border-accent ring-2 ring-accent/30" : "border-line",
                    )}
                  >
                    {s.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.photoUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" />
                    ) : (
                      <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent-soft font-display text-lg text-accent-ink">{s.name.charAt(0)}</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{s.name}</span>
                      <span className="block text-sm text-muted">
                        {formatDuration(s.durationMinutes)} · {formatMoney(s.priceCents)}
                      </span>
                    </span>
                    <span aria-hidden className={cx("grid size-6 shrink-0 place-items-center rounded-full border text-xs", sel ? "border-accent bg-accent text-accent-contrast" : "border-line")}>
                      {sel ? "✓" : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-3 flex gap-2">
            {hasPicker ? (
              <Button variant="secondary" onClick={() => setPicking(true)}>{t("booking.back")}</Button>
            ) : null}
            <Button className="flex-1" disabled={serviceIds.length === 0} onClick={() => {
              setDate(null);
              setMinute(null);
              go(1);
            }}>
              {t("booking.next")}
              {serviceIds.length ? ` · ${formatDuration(duration)} · ${formatMoney(total)}` : ""}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-3">
        {chosen.length ? (
          <p className="text-sm">
            <span className="font-medium">{chosen.map((c) => c.name).join(" + ")}</span> · {formatDuration(duration)} · {formatMoney(total)}
            {!reschedule ? (
              <>
                {" "}·{" "}
                <button type="button" className="text-accent-ink underline" onClick={() => go(0)}>
                  {t("booking.changeService")}
                </button>
              </>
            ) : null}
          </p>
        ) : null}
        <h2 className="font-display text-xl font-semibold">{t("booking.chooseDate")}</h2>
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-accent-soft disabled:opacity-30" onClick={() => shiftMonth(-1)} disabled={month <= today.slice(0, 7)} aria-label={t("booking.prevMonth")}>
              ‹
            </button>
            <h2 className="font-display text-lg font-semibold first-letter:uppercase">{monthLabel}</h2>
            <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-accent-soft" onClick={() => shiftMonth(1)} aria-label={t("booking.nextMonth")}>
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden>
            {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1" data-testid="calendar">
            {Array.from({ length: firstWeekday }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {Array.from({ length: daysInMonth(y, m) }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, "0")}`;
              const st = d < today ? "closed" : calendar[d];
              const enabled = st === "free" || st === "short_only";
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!enabled}
                  data-date={d}
                  data-status={st ?? "loading"}
                  onClick={() => {
                    setDate(d);
                    setMinute(null);
                    go(2);
                    void loadSlots(d);
                  }}
                  aria-label={`${longDate(d)}: ${st === "free" ? t("booking.legendFree") : st === "short_only" ? t("booking.legendShort") : st === "full" ? t("booking.legendFull") : t("booking.legendClosed")}`}
                  className={cx(
                    "relative grid aspect-square min-h-10 place-items-center rounded-xl text-sm font-medium transition",
                    st === "free" && "bg-accent-soft text-foreground hover:bg-accent hover:text-accent-contrast",
                    st === "short_only" && "border border-dashed border-accent text-foreground hover:bg-accent-soft",
                    st === "full" && "text-muted line-through",
                    (st === "closed" || !st) && "text-muted/50",
                    date === d && "!bg-accent !text-accent-contrast",
                  )}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-accent-soft" />{t("booking.legendFree")}</li>
            <li className="flex items-center gap-1.5"><span className="text-[10px] line-through">00</span>{t("booking.legendFull")}</li>
          </ul>
        </Card>
        {!reschedule ? (
          <Button variant="secondary" onClick={() => go(0)}>{t("booking.back")}</Button>
        ) : null}
        </div>
      ) : null}

      {step === 2 && date ? (
        <div className="space-y-4">
          <p className="text-sm">
            <span className="font-medium first-letter:uppercase">{longDate(date)}</span> ·{" "}
            <button type="button" className="text-accent-ink underline" onClick={() => go(1)}>
              {t("booking.changeDay")}
            </button>
          </p>
          <h2 className="font-display text-xl font-semibold">{t("booking.chooseTime")}</h2>
          {slots === null ? (
            <p className="text-sm text-muted">{t("booking.loading")}</p>
          ) : slots.length === 0 ? (
            <Card className="space-y-3 text-sm">
              <p>{t("booking.noTimes")}</p>
              {!reschedule ? (
                waitDone ? (
                  <p className="font-semibold text-ok" data-testid="waitlist-done">{t("booking.waitlistDone")}</p>
                ) : (
                  <div className="space-y-2" data-testid="waitlist">
                    <p className="font-semibold">{t("booking.waitlistTitle")}</p>
                    <Input aria-label={t("booking.yourName")} placeholder={t("booking.yourName")} value={name} onChange={(e) => setName(e.target.value)} />
                    <Input aria-label={t("booking.yourWhatsapp")} type="tel" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    <Button variant="secondary" disabled={busy || !name.trim() || !phone.trim()} onClick={joinWait}>{t("booking.waitlistCta")}</Button>
                  </div>
                )
              ) : null}
            </Card>
          ) : (
            (["morning", "afternoon", "evening"] as const).map((period) => {
              const list = slots.filter((s) => (period === "morning" ? s.minute < 720 : period === "afternoon" ? s.minute >= 720 && s.minute < 1080 : s.minute >= 1080));
              if (!list.length) return null;
              return (
                <div key={period} className="space-y-2">
                  <h3 className="text-sm font-semibold text-muted">{t(`booking.${period}`)}</h3>
                  <div className="grid grid-cols-4 gap-2" data-testid="flow-times">
                    {list.map((s) => (
                      <button
                        key={s.minute}
                        type="button"
                        aria-pressed={minute === s.minute}
                        onClick={() => {
                          setMinute(s.minute);
                          go(3);
                        }}
                        className={cx("min-h-11 rounded-2xl border text-sm font-semibold", minute === s.minute ? "border-accent bg-accent text-accent-contrast" : "border-line bg-surface hover:border-accent")}
                      >
                        {hhmm(s.minute)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
          <Button variant="secondary" onClick={() => go(1)}>{t("booking.back")}</Button>
        </div>
      ) : null}

      {step === 3 && date && minute !== null ? (
        <div className="space-y-4">
          <Card className="space-y-2">
            <h2 className="font-display text-xl font-semibold">{t("booking.summary")}</h2>
            <p className="font-medium first-letter:uppercase">
              {longDate(date)} · {hhmm(minute)}
            </p>
            <ul className="text-sm">
              {chosen.map((s) => (
                <li key={s.id} className="flex justify-between gap-3">
                  <span>{s.name} · {formatDuration(s.durationMinutes)}</span>
                  <span>{formatMoney(s.priceCents)}</span>
                </li>
              ))}
            </ul>
            {pro !== "any" ? <p className="text-sm text-muted">{t("booking.with", { nome: professionals.find((p) => p.id === pro)?.name ?? "" })}</p> : null}
            <p className="flex justify-between border-t border-line pt-2 font-semibold">
              <span>{t("booking.total")}</span>
              <span>{formatMoney(total)}</span>
            </p>
          </Card>

          {suggestions.length ? (
            <div className="flex flex-wrap gap-2" data-testid="suggestions">
              {suggestions.map((s) => (
                <Button key={s.minute} variant="secondary" onClick={() => setMinute(s.minute)}>
                  {hhmm(s.minute)}
                </Button>
              ))}
            </div>
          ) : null}

          {!reschedule && who ? (
            <div className="space-y-3">
              <p className="text-sm" data-testid="signed-as">
                {t("public.signedAs", { nome: who.name })} · {who.phone} ·{" "}
                <button type="button" className="text-accent-ink underline" onClick={reset}>
                  {t("public.notYou")}
                </button>
                <input ref={site} name="site" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px opacity-0" />
              </p>
              <Field label={t("booking.notes")}>
                <Input name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
              </Field>
              <Field label={t("booking.coupon")}>
                <Input name="coupon" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" />
              </Field>
            </div>
          ) : !reschedule ? (
            <div className="space-y-3">
              <Field label={t("booking.yourName")} error={fieldErrors.name}>
                <Input name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                <input ref={site} name="site" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px opacity-0" />
              </Field>
              <Field label={t("booking.yourWhatsapp")} hint={t("booking.whatsappHint")} error={fieldErrors.phone}>
                <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </Field>
              <Field label={t("booking.notes")}>
                <Input name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
              </Field>
              <Field label={t("booking.coupon")}>
                <Input name="coupon" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" />
              </Field>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="consent" className="mt-1 size-5 accent-[var(--accent-fill)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{t("booking.consent")}</span>
              </label>
            </div>
          ) : null}

          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => go(2)}>{t("booking.back")}</Button>
            <Button className="flex-1" disabled={busy || (!reschedule && (!name.trim() || !phone.trim() || !consent))} onClick={submit} data-testid="confirm-booking">
              {busy ? t("booking.confirming") : reschedule ? t("manage.reschedule") : t("booking.confirm")}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
