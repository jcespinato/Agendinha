import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/**
 * Normaliza um telefone para E.164 (+5511987654321). Padrão: Brasil.
 * Devolve null se o número não for válido.
 */
export function normalizePhone(input: string, defaultCountry: "BR" = "BR"): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const phone = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!phone || !phone.isValid()) return null;
  return phone.number;
}

/** Formata para exibição: +5511987654321 → (11) 98765-4321. */
export function formatPhone(e164: string): string {
  const phone = parsePhoneNumberFromString(e164);
  if (!phone) return e164;
  return phone.country === "BR" ? phone.formatNational() : phone.formatInternational();
}

/** Link wa.me (sem o "+"). */
export function waLink(e164: string, text?: string): string {
  const digits = e164.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
