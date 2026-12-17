import type { ConnectionState, WhatsAppProvider } from "./provider";
import { ProviderError } from "./provider";

/** Provider em memória: testes e demonstração. Guarda o que "enviou". */
export class MemoryProvider implements WhatsAppProvider {
  readonly name = "memory";
  sent: { instance: string; to: string; text: string }[] = [];
  states = new Map<string, ConnectionState>();
  failNext = 0;

  async ensureInstance(instance: string) {
    if (!this.states.has(instance)) this.states.set(instance, "disconnected");
  }
  async connect(instance: string) {
    // Na demonstração, "escanear" conecta na hora.
    this.states.set(instance, "connected");
    return { qr: null, state: "connected" as const };
  }
  async state(instance: string) {
    return this.states.get(instance) ?? "disconnected";
  }
  async sendText(instance: string, to: string, text: string) {
    if (this.failNext > 0) {
      this.failNext--;
      throw new ProviderError("falha simulada");
    }
    this.sent.push({ instance, to, text });
    return { id: `mem-${this.sent.length}` };
  }
  async logout(instance: string) {
    this.states.set(instance, "disconnected");
  }
}
