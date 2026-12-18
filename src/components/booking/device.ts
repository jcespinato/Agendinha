/** Utilidades do aparelho do cliente: lista local de horários e arquivo .ics. */

export type SavedBooking = { slug: string; business: string; url: string | null; startsAt: string; services: string[] };
const KEY = "agd-horarios";

export function savedBookings(): SavedBooking[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function rememberBooking(b: SavedBooking) {
  if (!b.url) return;
  const list = savedBookings().filter((x) => x.url !== b.url);
  list.unshift(b);
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
}

const icsDate = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

export function buildIcs(e: { title: string; start: string; end: string; url?: string; location?: string }) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mozzagenda//PT-BR",
    "BEGIN:VEVENT",
    `UID:${icsDate(e.start)}-${Math.random().toString(36).slice(2)}@mozzagenda`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    e.location ? `LOCATION:${esc(e.location)}` : "",
    e.url ? `URL:${e.url}` : "",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(e.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}

export function downloadIcs(e: Parameters<typeof buildIcs>[0]) {
  const blob = new Blob([buildIcs(e)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "agendamento.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
