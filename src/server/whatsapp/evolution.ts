import type { ConnectionState, InboundEvent, WhatsAppProvider } from "./provider";
import { ProviderError } from "./provider";

/** Gateway Evolution API v2 (https://doc.evolution-api.com). */
export class EvolutionProvider implements WhatsAppProvider {
  readonly name = "evolution";
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
        method,
        headers: { apikey: this.apiKey, "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new ProviderError(`gateway indisponível: ${String(err)}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderError(`gateway ${res.status}: ${text.slice(0, 200)}`, res.status >= 500 || res.status === 429);
    }
    return (await res.json().catch(() => ({}))) as T;
  }

  async ensureInstance(instance: string, webhookUrl: string) {
    try {
      await this.call("POST", "/instance/create", {
        instanceName: instance,
        integration: "WHATSAPP-BAILEYS",
        qrcode: true,
        webhook: { url: webhookUrl, enabled: true, byEvents: false, events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"] },
      });
    } catch (err) {
      // Já existe: só atualiza o webhook.
      if (err instanceof ProviderError && /already|exist|403/.test(err.message)) {
        await this.call("POST", `/webhook/set/${instance}`, {
          webhook: { url: webhookUrl, enabled: true, byEvents: false, events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"] },
        });
        return;
      }
      throw err;
    }
  }

  async connect(instance: string) {
    const r = await this.call<{ base64?: string; code?: string }>("GET", `/instance/connect/${instance}`);
    return { qr: r.base64 ?? null, state: (r.base64 ? "connecting" : await this.state(instance)) as ConnectionState };
  }

  async state(instance: string): Promise<ConnectionState> {
    const r = await this.call<{ instance?: { state?: string } }>("GET", `/instance/connectionState/${instance}`);
    return mapState(r.instance?.state);
  }

  async sendText(instance: string, toE164: string, text: string) {
    const r = await this.call<{ key?: { id?: string } }>("POST", `/message/sendText/${instance}`, { number: toE164.replace(/\D/g, ""), text });
    return { id: r.key?.id ?? null };
  }

  async logout(instance: string) {
    await this.call("DELETE", `/instance/logout/${instance}`);
  }
}

function mapState(s: string | undefined): ConnectionState {
  if (s === "open") return "connected";
  if (s === "connecting") return "connecting";
  return "disconnected";
}

/** Traduz o webhook do gateway para um evento do sistema. */
export function parseEvolutionWebhook(payload: unknown): InboundEvent {
  const p = payload as { event?: string; data?: Record<string, unknown> };
  const event = (p.event ?? "").toLowerCase().replace(/_/g, ".");
  if (event === "connection.update") return { type: "state", state: mapState(String(p.data?.state ?? "")) };
  if (event !== "messages.upsert") return { type: "ignored" };
  const d = p.data as { key?: { remoteJid?: string; fromMe?: boolean; id?: string }; message?: { conversation?: string; extendedTextMessage?: { text?: string } } };
  if (!d?.key || d.key.fromMe) return { type: "ignored" };
  const jid = d.key.remoteJid ?? "";
  if (!jid.endsWith("@s.whatsapp.net")) return { type: "ignored" }; // grupos e status
  const text = d.message?.conversation ?? d.message?.extendedTextMessage?.text ?? "";
  if (!text) return { type: "ignored" };
  return { type: "message", fromE164: `+${jid.split("@")[0]}`, text, providerMessageId: d.key.id ?? null };
}
