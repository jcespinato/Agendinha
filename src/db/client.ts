import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Conexão da aplicação. Usa o papel `agendinha_app` (DATABASE_URL), que NÃO tem BYPASSRLS:
 * as tabelas de negócio só devolvem linhas quando a transação define app.tenant_id.
 */
export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __agendinhaPool?: Pool; __agendinhaDb?: Db };

export function getPool(): Pool {
  if (!globalForDb.__agendinhaPool) {
    globalForDb.__agendinhaPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    });
  }
  return globalForDb.__agendinhaPool;
}

/**
 * Banco "de plataforma": só para tabelas sem tenant (tenants, users, sessions…).
 * Consultas a tabelas de negócio feitas por aqui não devolvem nada (RLS).
 * Para dados de um negócio, use `withTenant`.
 */
export function platformDb(): Db {
  if (!globalForDb.__agendinhaDb) {
    globalForDb.__agendinhaDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__agendinhaDb;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Executa `fn` numa transação com o contexto do negócio (`app.tenant_id`) definido.
 * É a ÚNICA forma de ler ou gravar dados de um negócio.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Tx) => Promise<T>,
  opts: { userId?: string } = {},
): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("withTenant: tenantId inválido");
  return platformDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    if (opts.userId) await tx.execute(sql`select set_config('app.user_id', ${opts.userId}, true)`);
    return fn(tx);
  });
}

/** Transação com apenas o usuário definido (lista os vínculos do próprio usuário). */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(userId)) throw new Error("withUser: userId inválido");
  return platformDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

export async function closeDb(): Promise<void> {
  await globalForDb.__agendinhaPool?.end();
  globalForDb.__agendinhaPool = undefined;
  globalForDb.__agendinhaDb = undefined;
}
