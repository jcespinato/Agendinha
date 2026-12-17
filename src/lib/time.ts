import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

/**
 * Datas: sempre gravadas em UTC (timestamptz) e exibidas no fuso do negócio
 * (padrão America/Sao_Paulo). RNF-09.
 */
export const DEFAULT_TZ = "America/Sao_Paulo";

/** Converte um instante UTC para a "hora de parede" no fuso do negócio. */
export function inZone(date: Date, tz: string = DEFAULT_TZ): TZDate {
  return new TZDate(date.getTime(), tz);
}

/** Constrói o instante UTC a partir de data local (AAAA-MM-DD) + minutos desde a meia-noite no fuso. */
export function zonedDateTimeToUtc(localDate: string, minutes: number, tz: string = DEFAULT_TZ): Date {
  const [y, m, d] = localDate.split("-").map(Number);
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return new Date(new TZDate(y, m - 1, d, h, min, 0, tz).getTime());
}

/** Data local (AAAA-MM-DD) de um instante no fuso do negócio. */
export function localDateKey(date: Date, tz: string = DEFAULT_TZ): string {
  return format(inZone(date, tz), "yyyy-MM-dd");
}

export function formatInZone(date: Date, pattern: string, tz: string = DEFAULT_TZ): string {
  return format(inZone(date, tz), pattern, { locale: ptBR });
}

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}min`;
}
