/** Logs estruturados (RNF-10): uma linha JSON por evento, fácil de filtrar com `docker compose logs | jq`. */
type Level = "info" | "warn" | "error";
function write(level: Level, msg: string, extra: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, msg, ...extra, at: new Date().toISOString() });
  if (level === "error") console.error(line);
  else console.log(line);
}
export const log = {
  info: (msg: string, extra?: Record<string, unknown>) => write("info", msg, extra),
  warn: (msg: string, extra?: Record<string, unknown>) => write("warn", msg, extra),
  error: (msg: string, extra?: Record<string, unknown>) => write("error", msg, extra),
};
