/** Planos da plataforma (D-56). Preço em centavos por mês; anual = 10 mensalidades. */
export const PLANS = ["essencial", "profissional"] as const;
export type Plan = (typeof PLANS)[number];

export const DEFAULT_PLAN: Plan = "profissional";

/** Profissionais ativos permitidos por plano. */
export const PLAN_MAX_PROFESSIONALS: Record<Plan, number> = { essencial: 1, profissional: 3 };

/** Mensagens automáticas por mês no Profissional; acima disso, cobrança à parte. */
export const PLAN_MONTHLY_MESSAGES = 400;

export const isPlan = (v: unknown): v is Plan => typeof v === "string" && (PLANS as readonly string[]).includes(v);

export function planPriceCents(plan: Plan): number {
  const env = plan === "essencial" ? process.env.PLAN_ESSENCIAL_CENTS : process.env.PLAN_PROFISSIONAL_CENTS;
  const fallback = plan === "essencial" ? 3990 : Number(process.env.PLATFORM_PRICE_CENTS ?? 6990);
  const n = Number(env);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Recursos do Profissional: WhatsApp automático, estatísticas e assistente. */
export const hasPro = (plan: string | null | undefined) => plan !== "essencial";
