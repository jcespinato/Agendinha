/**
 * Aviso de erro para o dono da plataforma (RNF-10), se ERROR_WEBHOOK_URL estiver no .env.
 * ntfy.sh (notificação no celular) recebe texto puro; Discord/Slack recebem JSON.
 * Repete o mesmo aviso no máximo uma vez a cada 10 minutos, para não lotar o celular.
 */
const lastSent = new Map<string, number>();
const QUIET_MS = 10 * 60 * 1000;

export async function sendAlert(text: string, key = text): Promise<void> {
  const hook = process.env.ERROR_WEBHOOK_URL;
  if (!hook) return;
  const now = Date.now();
  if ((lastSent.get(key) ?? 0) > now - QUIET_MS) return;
  lastSent.set(key, now);
  const body = text.slice(0, 500);
  const ntfy = /^https:\/\/ntfy\.sh\//.test(hook) || hook.includes("/ntfy");
  await fetch(hook, {
    method: "POST",
    headers: ntfy ? { "Content-Type": "text/plain; charset=utf-8", Title: "Mozzagenda: erro", Tags: "warning" } : { "Content-Type": "application/json" },
    body: ntfy ? body : JSON.stringify({ content: body, text: body }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}
