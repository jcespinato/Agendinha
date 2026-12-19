/**
 * Processo de jobs (rodar separado do web): `pnpm worker`.
 * Fase 0: só manutenção. Fases seguintes: lembretes, cobranças, mensagens de retorno.
 */
import "dotenv/config";
import { lt } from "drizzle-orm";
import { closeDb, platformDb } from "../db/client";
import { sessions } from "../db/schema";
import { pruneRateLimits } from "../server/auth/rate-limit";
import { activeTenants, runScheduledAutomations, sendDueMessages } from "../server/messaging";
import { runBillingCycle } from "../server/billing";
import { sendAlert } from "../server/alert";
import { QUEUES, getBoss } from "./queue";

const log = (msg: string, extra: object = {}) => console.log(JSON.stringify({ level: "info", msg, ...extra, at: new Date().toISOString() }));

export async function runMaintenance(): Promise<{ sessionsRemoved: number }> {
  await pruneRateLimits();
  const removed = await platformDb().delete(sessions).where(lt(sessions.expiresAt, new Date())).returning({ id: sessions.id });
  return { sessionsRemoved: removed.length };
}

/** Um passo do relógio de mensagens para todos os negócios ativos. Uma falha num negócio não para os outros. */
export async function runMessagingTick(now = new Date()) {
  let created = 0;
  let sent = 0;
  let failed = 0;
  for (const tenant of await activeTenants()) {
    try {
      created += await runScheduledAutomations(tenant, now);
      const r = await sendDueMessages(tenant, now);
      sent += r.sent;
      failed += r.failed;
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "tick de mensagens", tenant: tenant.id, err: String(err) }));
      await sendAlert(`Falha ao enviar mensagens (${tenant.name}): ${String(err).slice(0, 200)}`, `tick:${tenant.id}`);
    }
  }
  return { created, sent, failed };
}

async function main() {
  const boss = await getBoss();
  await boss.schedule(QUEUES.maintenance, "*/15 * * * *", {}, { tz: "America/Sao_Paulo" });
  await boss.work(QUEUES.maintenance, async () => {
    const result = await runMaintenance();
    log("manutenção concluída", result);
  });
  // A cada minuto: gera lembretes/automações vencidos e envia a caixa de saída de cada negócio.
  await boss.schedule(QUEUES.messaging, "* * * * *", {}, { tz: "America/Sao_Paulo" });
  await boss.work(QUEUES.messaging, async () => {
    const result = await runMessagingTick();
    if (result.created || result.sent || result.failed) log("mensagens", result);
  });
  // Todo dia às 6h: faturas da mensalidade, inadimplência, bloqueio e exclusões vencidas.
  await boss.schedule(QUEUES.billing, "0 6 * * *", {}, { tz: "America/Sao_Paulo" });
  await boss.work(QUEUES.billing, async () => {
    log("cobrança da plataforma", await runBillingCycle());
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
