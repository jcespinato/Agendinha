import { and, count, eq, gt, lt } from "drizzle-orm";
import { platformDb } from "@/db/client";
import { rateLimitHits } from "@/db/schema";

/**
 * Rate limit simples guardado no Postgres (sem Redis). Conta tentativas por chave
 * numa janela deslizante. Ver DECISOES D-09.
 */
export async function hitRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const db = platformDb();
  const since = new Date(Date.now() - windowMs);
  const [{ value }] = await db
    .select({ value: count() })
    .from(rateLimitHits)
    .where(and(eq(rateLimitHits.key, key), gt(rateLimitHits.createdAt, since)));
  if (value >= limit) return true;
  await db.insert(rateLimitHits).values({ key });
  return false;
}

export async function clearRateLimit(key: string): Promise<void> {
  await platformDb().delete(rateLimitHits).where(eq(rateLimitHits.key, key));
}

export async function pruneRateLimits(olderThanMs = 24 * 60 * 60 * 1000): Promise<void> {
  await platformDb()
    .delete(rateLimitHits)
    .where(lt(rateLimitHits.createdAt, new Date(Date.now() - olderThanMs)));
}
