import { CloudApiProvider } from "./cloud";
import { EvolutionProvider } from "./evolution";
import { MemoryProvider } from "./memory";
import type { WhatsAppProvider } from "./provider";

const g = globalThis as unknown as { __agdWhats?: WhatsAppProvider };

/**
 * Provider configurado por WHATSAPP_PROVIDER (cloud | evolution | memory). Sem configuração: evolution
 * em produção e memory (simulado, nada sai de verdade) em desenvolvimento e na demonstração.
 */
export function whatsappKind(): "cloud" | "evolution" | "memory" {
  const v = process.env.WHATSAPP_PROVIDER;
  if (v === "cloud" || v === "evolution" || v === "memory") return v;
  return process.env.NODE_ENV === "production" ? "evolution" : "memory";
}

export function whatsapp(): WhatsAppProvider {
  if (!g.__agdWhats) {
    const kind = whatsappKind();
    g.__agdWhats =
      kind === "cloud"
        ? new CloudApiProvider({ token: process.env.WHATSAPP_CLOUD_TOKEN ?? "", phoneNumberId: process.env.WHATSAPP_CLOUD_PHONE_ID ?? "", version: process.env.WHATSAPP_CLOUD_API_VERSION || "v23.0" })
        : kind === "evolution"
        ? new EvolutionProvider(process.env.EVOLUTION_API_URL ?? "http://evolution:8080", process.env.EVOLUTION_API_KEY ?? "")
        : new MemoryProvider();
  }
  return g.__agdWhats;
}

/** Só para testes: troca o provider. */
export function setWhatsAppProvider(p: WhatsAppProvider | undefined) {
  g.__agdWhats = p;
}

export type { WhatsAppProvider } from "./provider";
