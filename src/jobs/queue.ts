import { PgBoss } from "pg-boss";

/**
 * Fila de jobs (SDD §7.5) com pg-boss: roda no próprio PostgreSQL (schema `pgboss`),
 * com retentativas. Nada disso roda dentro da requisição web.
 * Ver DECISOES D-07.
 */
export const QUEUES = {
  maintenance: "system.maintenance",
  messaging: "messaging.tick",
  billing: "billing.daily",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const g = globalThis as unknown as { __agendinhaBoss?: Promise<PgBoss> };

export function getBoss(): Promise<PgBoss> {
  if (!g.__agendinhaBoss) {
    g.__agendinhaBoss = (async () => {
      const boss = new PgBoss({
        connectionString: process.env.DATABASE_URL,
        schema: "pgboss",
        // O schema é criado por scripts/migrate.ts (o papel da aplicação não cria schemas).
        createSchema: false,
      });
      boss.on("error", (err) => console.error(JSON.stringify({ level: "error", msg: "pg-boss", err: String(err) })));
      await boss.start();
      // "singleton": só um tick de mensagens roda por vez (evita envio duplicado se um demorar).
      for (const name of Object.values(QUEUES)) await boss.createQueue(name, { policy: name === QUEUES.messaging ? "singleton" : "standard" });
      return boss;
    })();
  }
  return g.__agendinhaBoss;
}

/**
 * Enfileira um job. A idempotência dos envios (ex.: não mandar o mesmo lembrete duas vezes)
 * fica nas tabelas de mensagens, com chave única no banco (Fase 2), não na fila.
 */
export async function enqueue(name: QueueName, data: object, opts: { startAfter?: Date } = {}) {
  const boss = await getBoss();
  return boss.send(name, data, {
    startAfter: opts.startAfter,
    retryLimit: 5,
    retryBackoff: true,
  });
}

export async function stopBoss(): Promise<void> {
  const p = g.__agendinhaBoss;
  g.__agendinhaBoss = undefined;
  if (p) await (await p).stop({ graceful: false });
}
