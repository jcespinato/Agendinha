import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { ApiError } from "./api";
import { BookingError } from "./booking";
import { resolveSlug, type Tenant } from "./tenants";

/** Negócio de uma rota pública; suspenso ou inexistente vira erro. */
export async function publicTenant(slug: string): Promise<Tenant> {
  const res = await resolveSlug(slug);
  if (res.kind === "redirect") {
    const again = await resolveSlug(res.slug);
    if (again.kind === "tenant") return checkOpen(again.tenant);
  }
  if (res.kind !== "tenant") throw new ApiError(404, "not_found", "Negócio não encontrado.");
  return checkOpen(res.tenant);
}

function checkOpen(t: Tenant) {
  if (t.status === "suspended" || t.deletionRequestedAt) throw new ApiError(410, "unavailable", "Página indisponível.");
  return t;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ids = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(",").filter(Boolean) : []))
  .pipe(z.array(z.uuid()).max(5));
export const dateParam = z.string().regex(DATE);
export const proParam = z
  .string()
  .optional()
  .transform((v) => (v && v !== "any" ? v : null))
  .pipe(z.uuid().nullable());

export const bookingBody = z.object({
  // Anti-robô: campo invisível. Gente de verdade não preenche (D-39).
  site: z.string().max(0, "Dados inválidos.").optional(),
  serviceIds: z.array(z.uuid()).min(1).max(5),
  professionalId: z.uuid().nullable().optional(),
  date: dateParam,
  minute: z.number().int().min(0).max(24 * 60),
  name: z.string().trim().min(2, "Informe seu nome.").max(80),
  phone: z
    .string()
    .transform((v, ctx) => {
      const p = normalizePhone(v);
      if (!p) {
        ctx.addIssue({ code: "custom", message: "WhatsApp inválido." });
        return z.NEVER;
      }
      return p;
    }),
  consent: z.boolean(),
  notes: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().min(8).max(80).nullable().optional(),
  couponCode: z.string().trim().max(30).nullable().optional(),
});

const MESSAGES: Record<BookingError["code"], [number, string]> = {
  invalid_services: [400, "Escolha serviços válidos."],
  invalid_professional: [400, "Este profissional não faz esse serviço."],
  slot_unavailable: [409, "Esse horário acabou de ser ocupado. Escolha outro."],
  customer_blocked: [403, "Não foi possível agendar online. Fale com o estabelecimento."],
  too_late_to_change: [409, "Já passou do prazo para mudar este horário. Fale com o estabelecimento."],
  not_found: [404, "Agendamento não encontrado."],
  already_cancelled: [409, "Este agendamento já foi cancelado."],
  invalid_coupon: [400, "Cupom inválido ou esgotado."],
};

export function bookingApiError(err: unknown): never {
  if (err instanceof BookingError) {
    const [status, message] = MESSAGES[err.code];
    throw new ApiError(status, err.code, message, err.suggestions.length ? { suggestions: err.suggestions } : undefined);
  }
  throw err;
}

export const bookingMessage = (code: BookingError["code"]) => MESSAGES[code][1];

/** IP do cliente atrás do proxy (Caddy põe o X-Forwarded-For). */
export function ipFrom(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? null;
}
