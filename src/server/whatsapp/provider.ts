/**
 * Interface do gateway de WhatsApp (decisão 7 do SDD). O sistema só conversa com esta interface;
 * há o WhatsApp oficial (Cloud API da Meta), o gateway Evolution API (código aberto) e um
 * provider em memória para testes e para a demonstração.
 */
import type { TemplateSend } from "./templates";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "expired";

export interface WhatsAppProvider {
  readonly name: string;
  /** Cria (ou garante) a instância do negócio apontando o webhook de entrada. */
  ensureInstance(instance: string, webhookUrl: string): Promise<void>;
  /** QR code (data URL) para o dono escanear com o celular. */
  connect(instance: string): Promise<{ qr: string | null; state: ConnectionState }>;
  state(instance: string): Promise<ConnectionState>;
  sendText(instance: string, toE164: string, text: string): Promise<{ id: string | null }>;
  /** Só no WhatsApp oficial: envia um modelo aprovado pela Meta. */
  sendTemplate?(instance: string, toE164: string, template: TemplateSend): Promise<{ id: string | null }>;
  logout(instance: string): Promise<void>;
}

export type InboundEvent =
  | { type: "message"; fromE164: string; text: string; providerMessageId: string | null }
  | { type: "state"; state: ConnectionState }
  | { type: "ignored" };

export class ProviderError extends Error {
  constructor(message: string, public readonly retryable = true) {
    super(message);
  }
}
