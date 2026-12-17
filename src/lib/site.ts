import { waLink } from "./phone";

/** Configurações do site da plataforma (ver .env.example). */
export function signupOpen(): boolean {
  return process.env.SIGNUP_OPEN === "true";
}

/** Link de contato comercial: WhatsApp do dono da plataforma, se configurado. */
export function contactUrl(text = "Olá! Quero conhecer o Agendinha."): string {
  const phone = process.env.CONTACT_WHATSAPP?.trim();
  if (phone) return waLink(phone.startsWith("+") ? phone : `+${phone.replace(/\D/g, "")}`, text);
  return process.env.CONTACT_URL || "https://mozzatech.com.br";
}
