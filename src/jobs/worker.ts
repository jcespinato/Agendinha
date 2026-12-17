/**
 * Processo de jobs (rodar separado do web): `pnpm worker`.
 * Fase 0: só manutenção. Fases seguintes: lembretes, cobranças, mensagens de retorno.
 */
import "dotenv/config";
import { lt } from "drizzle-orm";
import { closeDb, platformDb } from "../db/client";
import { sessions } from "../db/schema";
import { pruneRateLimits } from "../server/auth/rate-limit";
import { QUEUES, getBoss } from "./queue";

const log = (msg: string, extra: object = {}) => console.log(JSON.stringify({ level: "info", msg, ...extra, at: new Date().toISOString() }));

export async function runMaintenance(): Promise<{ sessionsRemoved: number }> {
  await pruneRateLimits();
  const removed = await platformDb().delete(sessions).where(lt(sessions.expiresAt, new Date())).returning({ id: sessions.id });
  return { sessionsRemoved: removed.length };
}

async function main() {
  const boss = await getBoss();
  await boss.schedule(QUEUES.maintenance, "*/15 * * * *", {}, { tz: "America/Sao_Paulo" });
  await boss.work(QUEUES.maintenance, async () => {
    const result = await runMaintenance();
    log("manutenção concluída", result);
  });
  log("worker iniciado", { queues: Object.values(QUEUES) });

  const shutdown = async () => {
    log("encerrando worker");
    await boss.stop({ graceful: true, timeout: 20_000 });
    await closeDb();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
