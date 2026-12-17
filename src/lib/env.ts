import { z } from "zod";

/**
 * Variáveis de ambiente (ver .env.example). Lidas sob demanda para que `next build`
 * funcione sem banco configurado.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  DEFAULT_TIMEZONE: z.string().default("America/Sao_Paulo"),
  TRIAL_DAYS: z.coerce.number().int().positive().default(7),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
