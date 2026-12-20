/**
 * Cadastra na Meta os modelos de mensagem do WhatsApp oficial (src/server/whatsapp/templates.ts)
 * e mostra a situação de cada um (aprovado, em análise, recusado).
 *   pnpm whatsapp:modelos
 * Usa WHATSAPP_CLOUD_TOKEN e WHATSAPP_CLOUD_WABA_ID do .env. Pode rodar de novo: só cria os que faltam.
 * Só cadastra os modelos das automações ativas (src/server/automation-kinds.ts).
 *   pnpm whatsapp:modelos --limpar   apaga na Meta os modelos agd_* que o sistema não usa mais.
 */
import "dotenv/config";
import { ACTIVE_AUTOMATION_KINDS } from "../src/server/automation-kinds";
import { TEMPLATES, TEMPLATE_LANGUAGE } from "../src/server/whatsapp/templates";

const ACTIVE = ACTIVE_AUTOMATION_KINDS.map((k) => TEMPLATES[k]);

const token = process.env.WHATSAPP_CLOUD_TOKEN ?? "";
const waba = process.env.WHATSAPP_CLOUD_WABA_ID ?? "";
const version = process.env.WHATSAPP_CLOUD_API_VERSION || "v23.0";
const api = `https://graph.facebook.com/${version}/${waba}/message_templates`;

async function graph<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } };
  if (!res.ok) throw new Error(json.error?.error_user_msg ?? json.error?.message ?? `HTTP ${res.status}`);
  return json;
}

async function main() {
  if (!token || !waba) {
    console.error("Preencha WHATSAPP_CLOUD_TOKEN e WHATSAPP_CLOUD_WABA_ID no .env.");
    process.exit(1);
  }
  const existing = await graph<{ data: { name: string; status: string; language: string }[] }>(`${api}?fields=name,status,language&limit=200`);
  const status = new Map(existing.data.filter((t) => t.language === TEMPLATE_LANGUAGE).map((t) => [t.name, t.status]));
  let failed = 0;
  if (process.argv.includes("--limpar")) {
    const keep = new Set(ACTIVE.map((t) => t.name));
    for (const name of new Set(existing.data.map((t) => t.name))) {
      if (!name.startsWith("agd_") || keep.has(name)) continue;
      try {
        await graph(`${api}?name=${encodeURIComponent(name)}`, { method: "DELETE" });
        console.log(`🗑 ${name}: apagado`);
      } catch (err) {
        failed++;
        console.error(`✗ ${name}: ${(err as Error).message}`);
      }
    }
  }
  for (const t of ACTIVE) {
    if (status.has(t.name)) {
      console.log(`• ${t.name}: ${status.get(t.name)}`);
      continue;
    }
    try {
      const r = await graph<{ status?: string }>(api, {
        method: "POST",
        body: JSON.stringify({
          name: t.name,
          language: TEMPLATE_LANGUAGE,
          category: t.category,
          parameter_format: "named",
          components: [
            {
              type: "body",
              text: t.body,
              example: { body_text_named_params: Object.entries(t.examples).map(([param_name, example]) => ({ param_name, example })) },
            },
          ],
        }),
      });
      console.log(`✓ ${t.name}: criado (${r.status ?? "em análise"})`);
    } catch (err) {
      failed++;
      console.error(`✗ ${t.name}: ${(err as Error).message}`);
    }
  }
  console.log("\nA Meta costuma aprovar em minutos. Rode de novo para ver a situação. Enquanto um modelo não for aprovado, aquela mensagem fica com erro no histórico e o painel mostra o botão para mandar pelo WhatsApp.");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
