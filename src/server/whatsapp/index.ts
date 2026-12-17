import { EvolutionProvider } from "./evolution";
import { MemoryProvider } from "./memory";
import type { WhatsAppProvider } from "./provider";

const g = globalThis as unknown as { __agdWhats?: WhatsAppProvider };

/**
 * Provider configurado por WHATSAPP_PROVIDER (evolution | memory). Sem configuração: evolution em
 * produção e memory (simulado, nada sai de verdade) em desenvolvimento e na demonstração.
 */
export function whatsappKind(): "evolution" | "memory" {
  const v = process.env.WHATSAPP_PROVIDER;
  if (v === "evolution" || v === "memory") return v;
  return process.env.NODE_ENV === "production" ? "evolution" : "memory";
}

export function whatsapp(): WhatsAppProvider {
  if (!g.__agdWhats) {
    const kind = whatsappKind();
    g.__agdWhats =
      kind === "evolution"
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
