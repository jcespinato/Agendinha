import { COMPANY } from "./company";
import { waLink } from "./phone";

/** Configurações do site da plataforma (ver .env.example). */
export function signupOpen(): boolean {
  return process.env.SIGNUP_OPEN === "true";
}

/** Link de contato comercial: WhatsApp do .env (CONTACT_WHATSAPP) ou, sem ele, o da Mozzatech. */
export function contactUrl(text = "Olá! Quero conhecer a Mozzagenda."): string {
  const phone = process.env.CONTACT_WHATSAPP?.trim();
  if (phone) return waLink(phone.startsWith("+") ? phone : `+${phone.replace(/\D/g, "")}`, text);
  return waLink(COMPANY.whatsapp, text);
}
