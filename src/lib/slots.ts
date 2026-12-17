import { addDays, format } from "date-fns";
import { TZDate } from "@date-fns/tz";
import { zonedDateTimeToUtc } from "./time";

/**
 * Motor de horários livres (RF-04, RF-05). Função pura: recebe a jornada, os períodos
 * ocupados e as regras, e devolve os inícios possíveis. Quem chama carrega os dados do banco.
 *
 * - A jornada vem em minutos desde a meia-noite no fuso do negócio; a pausa é o espaço
 *   entre dois intervalos do mesmo dia.
 * - O atendimento precisa caber inteiro num intervalo; o buffer (limpeza/preparo) pode
 *   passar do fim do expediente, mas não pode encostar no próximo atendimento.
 * - Os inícios andam de `step` em `step` minutos contados do começo de cada intervalo.
 * - A conversão para UTC é feita dia a dia, então o horário de verão é respeitado.
 */

export type Interval = { start: number; end: number }; // minutos locais
export type Busy = { start: Date; end: Date }; // instantes UTC, fim exclusivo

export type ProfessionalDay = {
  id: string;
  intervals: Interval[];
  busy: Busy[];
};

export type SlotRules = {
  durationMinutes: number;
  bufferMinutes: number;
  stepMinutes: number;
  now: Date;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  tz: string;
};

/** Janela em que um serviço pode ser feito, por dia da semana (minutos locais). */
export type ServiceWindow = { weekday: number; start: number; end: number };

/**
 * Restringe a jornada às janelas de cada serviço escolhido (interseção de todas).
 * Serviço sem janelas (nulo ou vazio) não restringe nada.
 */
export function restrictIntervals(intervals: Interval[], windowsPerService: (ServiceWindow[] | null | undefined)[], weekday: number): Interval[] {
  let out = intervals;
  for (const windows of windowsPerService) {
    if (!windows || windows.length === 0) continue;
    const today = windows.filter((w) => w.weekday === weekday);
    const next: Interval[] = [];
    for (const iv of out)
      for (const w of today) {
        const start = Math.max(iv.start, w.start);
        const end = Math.min(iv.end, w.end);
        if (end > start) next.push({ start, end });
      }
    out = next.sort((a, b) => a.start - b.start);
  }
  return out;
}

export type Slot = { minute: number; startsAt: Date; professionalIds: string[] };

const overlaps = (aStart: number, aEnd: number, b: Busy) => aStart < b.end.getTime() && b.start.getTime() < aEnd;

/** Horários livres de um dia (data local AAAA-MM-DD) somando todos os profissionais informados. */
export function freeSlots(date: string, pros: ProfessionalDay[], rules: SlotRules): Slot[] {
  const earliest = rules.now.getTime() + rules.minAdvanceMinutes * 60_000;
  const lastDay = localDate(addDays(new TZDate(rules.now.getTime(), rules.tz), rules.maxAdvanceDays));
  if (date > lastDay) return [];
  const step = Math.max(5, rules.stepMinutes);
  const byMinute = new Map<number, string[]>();

  for (const pro of pros) {
    for (const iv of pro.intervals) {
      for (let m = iv.start; m + rules.durationMinutes <= iv.end; m += step) {
        const start = zonedDateTimeToUtc(date, m, rules.tz).getTime();
        if (start < earliest) continue;
        const blockEnd = start + (rules.durationMinutes + rules.bufferMinutes) * 60_000;
        if (pro.busy.some((b) => overlaps(start, blockEnd, b))) continue;
        byMinute.set(m, [...(byMinute.get(m) ?? []), pro.id]);
      }
    }
  }

  return [...byMinute.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, professionalIds]) => ({
      minute,
      startsAt: zonedDateTimeToUtc(date, minute, rules.tz),
      professionalIds,
    }));
}

export type DayStatus = "free" | "short_only" | "full" | "closed";

/**
 * Situação do dia para o calendário (RF-36): livre para qualquer serviço, só serviços curtos,
 * cheio ou sem expediente.
 */
export function dayStatus(
  date: string,
  pros: ProfessionalDay[],
  rules: Omit<SlotRules, "durationMinutes" | "bufferMinutes">,
  shortest: { durationMinutes: number; bufferMinutes: number },
  longest: { durationMinutes: number; bufferMinutes: number },
): DayStatus {
  if (!pros.some((p) => p.intervals.length > 0)) return "closed";
  const longFree = freeSlots(date, pros, { ...rules, ...longest });
  if (longFree.length > 0) return "free";
  const shortFree = freeSlots(date, pros, { ...rules, ...shortest });
  return shortFree.length > 0 ? "short_only" : "full";
}

export function localDate(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

/** Dia da semana (0 = domingo) de uma data local AAAA-MM-DD. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Lista de datas locais a partir de `from` (inclusive). */
export function dateRange(from: string, days: number): string[] {
  const [y, m, d] = from.split("-").map(Number);
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

/** Soma duração e preço de vários serviços; o buffer usado é o do último serviço. */
export function combineServices(list: { durationMinutes: number; priceCents: number; bufferMinutes: number }[]) {
  return {
    durationMinutes: list.reduce((s, x) => s + x.durationMinutes, 0),
    priceCents: list.reduce((s, x) => s + x.priceCents, 0),
    bufferMinutes: list.length ? list[list.length - 1].bufferMinutes : 0,
  };
}
