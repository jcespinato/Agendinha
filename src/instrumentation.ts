import type { Instrumentation } from "next";

/**
 * Rastreio de erros do servidor (RNF-10): todo erro vira uma linha JSON no log e, se
 * ERROR_WEBHOOK_URL estiver configurada (ex.: um canal do Slack/Discord), um aviso curto.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const message = err instanceof Error ? err.message : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined;
  console.error(JSON.stringify({ level: "error", msg: "erro no servidor", error: message, digest, path: request.path, method: request.method, route: context.routePath, at: new Date().toISOString() }));
  const hook = process.env.ERROR_WEBHOOK_URL;
  if (hook) {
    await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `Mozzagenda: erro em ${request.method} ${request.path} (${digest ?? "sem digest"}): ${message.slice(0, 300)}` }),
    }).catch(() => {});
  }
};
