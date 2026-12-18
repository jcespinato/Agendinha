import { createHmac, timingSafeEqual } from "node:crypto";
import type { ConnectionState, WhatsAppProvider } from "./provider";
import { ProviderError } from "./provider";
import type { TemplateSend } from "./templates";

/**
 * WhatsApp oficial (Cloud API da Meta). Um número da plataforma envia por todos os negócios;
 * não há QR code nem instância por negócio. Fora da janela de 24h só saem modelos aprovados
 * (templates.ts); texto livre só nas respostas ao cliente que acabou de escrever.
 */
export class CloudApiProvider implements WhatsAppProvider {
  readonly name = "cloud";
  constructor(
    private readonly cfg: { token: string; phoneNumberId: string; version: string; baseUrl?: string },
  ) {}

  private async post(body: unknown): Promise<{ id: string | null }> {
    if (!this.cfg.token || !this.cfg.phoneNumberId) throw new ProviderError("WhatsApp oficial sem WHATSAPP_CLOUD_TOKEN ou WHATSAPP_CLOUD_PHONE_ID", false);
    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl ?? "https://graph.facebook.com"}/${this.cfg.version}/${this.cfg.phoneNumberId}/messages`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.cfg.token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new ProviderError(`Meta indisponível: ${String(err)}`);
    }
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok) {
      const msg = json.error?.message ?? `HTTP ${res.status}`;
      // 429 e 5xx valem nova tentativa; erro de modelo, número ou token não.
      throw new ProviderError(`Meta ${res.status}: ${msg}`.slice(0, 300), res.status >= 500 || res.status === 429);
    }
    return { id: json.messages?.[0]?.id ?? null };
  }

  async ensureInstance() {}
  async connect() {
    return { qr: null, state: "connected" as ConnectionState };
  }
  async state(): Promise<ConnectionState> {
    return "connected";
  }
  async logout() {}

  sendText(_instance: string, to: string, text: string) {
    return this.post({ messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/^\+/, ""), type: "text", text: { body: text, preview_url: false } });
  }

  sendTemplate(_instance: string, to: string, t: TemplateSend) {
    return this.post({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: to.replace(/^\+/, ""),
      type: "template",
      template: {
        name: t.name,
        language: { code: t.language },
        components: [{ type: "body", parameters: Object.entries(t.params).map(([k, v]) => ({ type: "text", parameter_name: k, text: v })) }],
      },
    });
  }
}

/** Confere a assinatura X-Hub-Signature-256 que a Meta manda no webhook. */
export function validMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const got = header.slice(7);
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

type MetaWebhook = {
  entry?: { changes?: { value?: { messages?: { from?: string; id?: string; type?: string; text?: { body?: string }; button?: { text?: string } }[] } }[] }[];
};

/**
 * A Meta às vezes entrega celulares do Brasil sem o nono dígito (55 11 8765-4321); os clientes
 * ficam guardados com ele (55 11 98765-4321).
 */
export function brMobile(from: string): string {
  const d = from.replace(/\D/g, "");
  const m = /^55(\d{2})([6-9]\d{7})$/.exec(d);
  return m ? `+55${m[1]}9${m[2]}` : `+${d}`;
}

/** Mensagens de texto recebidas num webhook da Meta (status de entrega e outros eventos são ignorados). */
export function parseMetaInbound(payload: unknown): { fromE164: string; text: string; id: string | null }[] {
  const out: { fromE164: string; text: string; id: string | null }[] = [];
  for (const e of (payload as MetaWebhook)?.entry ?? [])
    for (const c of e.changes ?? [])
      for (const m of c.value?.messages ?? []) {
        const text = m.text?.body ?? m.button?.text;
        if (m.from && text) out.push({ fromE164: brMobile(m.from), text, id: m.id ?? null });
      }
  return out;
}
