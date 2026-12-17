import { EvolutionProvider } from "./evolution";
import { MemoryProvider } from "./memory";
import type { WhatsAppProvider } from "./provider";

const g = globalThis as unknown as { __agdWhats?: WhatsAppProvider };

/** Provider configurado por WHATSAPP_PROVIDER (evolution | memory). Sem configuração: memory. */
export function whatsapp(): WhatsAppProvider {
  if (!g.__agdWhats) {
    const kind = process.env.WHATSAPP_PROVIDER ?? "memory";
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
