/**
 * Plano B do assistente (SDD §5.4): se o conector MCP deixar de ser suportado pelos apps de IA,
 * a Mozzagenda pode falar com um modelo por API e expor as MESMAS ferramentas (tools.ts) num chat
 * próprio do painel ou pelo WhatsApp do dono. Fica desligado: só a interface está pronta.
 */
export interface AssistantProvider {
  readonly name: string;
  /** Recebe a mensagem do dono e devolve a resposta, chamando as ferramentas quando precisar. */
  reply(input: { tenantId: string; userId: string; message: string; history: { role: "user" | "assistant"; text: string }[] }): Promise<string>;
}

export class DisabledAssistant implements AssistantProvider {
  readonly name = "desligado";
  async reply(): Promise<string> {
    return "O assistente embutido está desligado. Conecte o seu app de IA em Configurações → Assistente.";
  }
}

export function assistant(): AssistantProvider {
  return new DisabledAssistant();
}
