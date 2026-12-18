/**
 * Modelos de mensagem do WhatsApp oficial (API da Meta). Fora da janela de 24h depois que o cliente
 * escreveu, a Meta só deixa enviar modelos aprovados; o texto é fixo e só as variáveis mudam.
 * Por isso, com o WhatsApp oficial, o texto de cada automação vem daqui (o painel liga, desliga e
 * ajusta os horários). `pnpm whatsapp:modelos` cadastra todos na Meta de uma vez.
 *
 * Regras da Meta seguidas aqui: variáveis nomeadas em minúsculas, o texto não começa nem termina
 * numa variável e cada variável tem um exemplo.
 */

export type TemplateCategory = "UTILITY" | "MARKETING";
export type TemplateDef = { name: string; category: TemplateCategory; body: string; examples: Record<string, string> };

export const TEMPLATE_LANGUAGE = "pt_BR";

const EX: Record<string, string> = {
  cliente: "Carlos",
  negocio: "Barbearia do João",
  data: "sexta-feira, 19/12",
  hora: "14:30",
  servicos: "Corte masculino + Barba",
  profissional: "Pedro",
  link: "https://mozzagenda.com.br/barbeariajoao/meus-horarios",
  agendar: "https://mozzagenda.com.br/barbeariajoao",
  telefone: "(11) 98765-4321",
  motivo: "Imprevisto",
  valor: "R$ 45,00",
  pix: "barbearia@email.com (João Pereira)",
  vencimento: "20/12",
  quantidade: "8",
  primeiro: "09:00",
  atrasado: "R$ 30,00",
  texto: "Nesta semana o corte está com 10% de desconto.",
};

const def = (name: string, category: TemplateCategory, body: string): TemplateDef => {
  const vars = [...body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
  return { name, category, body, examples: Object.fromEntries(vars.map((v) => [v, EX[v] ?? v])) };
};

/** Um modelo por tipo de mensagem (as chaves são os tipos da tabela `messages`). */
export const TEMPLATES: Record<string, TemplateDef> = {
  confirmation: def("agd_confirmacao", "UTILITY", "Olá, {{cliente}}! Seu horário na {{negocio}} está marcado: {{data}} às {{hora}} ({{servicos}}, com {{profissional}}).\n\nPara ver, cancelar ou remarcar: {{link}}\n\nAté lá!"),
  reminder_24h: def("agd_lembrete_dia", "UTILITY", "Oi, {{cliente}}! Lembrete: {{data}} às {{hora}} você tem {{servicos}} na {{negocio}}.\n\nResponda 1 para CONFIRMAR ou 2 para CANCELAR."),
  reminder_2h: def("agd_lembrete_hora", "UTILITY", "Oi, {{cliente}}! Daqui a pouco, às {{hora}}, é o seu horário na {{negocio}}. Se não puder vir, responda 2."),
  reschedule: def("agd_remarcado", "UTILITY", "Oi, {{cliente}}! Seu horário na {{negocio}} mudou para {{data}} às {{hora}}.\n\nDetalhes: {{link}}\n\nAté lá!"),
  cancel: def("agd_cancelado", "UTILITY", "Oi, {{cliente}}. Seu horário de {{data}} às {{hora}} na {{negocio}} foi cancelado.\n\nPara marcar de novo: {{agendar}}\n\nObrigado!"),
  waitlist: def("agd_vaga_aberta", "UTILITY", "Oi, {{cliente}}! Abriu um horário no dia {{data}} na {{negocio}}, como você pediu.\n\nPara garantir: {{agendar}}\n\nAté logo!"),
  post_service: def("agd_pos_atendimento", "MARKETING", "Obrigado pela visita, {{cliente}}! Foi um prazer te atender na {{negocio}}.\n\nQuando quiser voltar, é só marcar: {{agendar}}\n\nPara não receber mais, responda SAIR."),
  no_show: def("agd_falta", "MARKETING", "Oi, {{cliente}}, sentimos sua falta hoje na {{negocio}}. Aconteceu alguma coisa?\n\nPara remarcar: {{agendar}}\n\nPara não receber mais, responda SAIR."),
  missing: def("agd_saudade", "MARKETING", "Oi, {{cliente}}! Faz tempo que você não vem na {{negocio}}. Que tal agendar?\n\n{{agendar}}\n\nPara não receber mais, responda SAIR."),
  birthday: def("agd_aniversario", "MARKETING", "Feliz aniversário, {{cliente}}! Um abraço de toda a equipe da {{negocio}}.\n\nPara não receber mais, responda SAIR."),
  manual: def("agd_recado", "MARKETING", "Olá, {{cliente}}! Recado da {{negocio}}:\n\n{{texto}}\n\nPara não receber mais, responda SAIR."),
  owner_new: def("agd_dono_novo", "UTILITY", "Novo agendamento na {{negocio}}: {{cliente}} ({{telefone}}), {{servicos}}, {{data}} às {{hora}} com {{profissional}}."),
  owner_cancel: def("agd_dono_cancelado", "UTILITY", "Cancelado na {{negocio}}: {{cliente}}, {{data}} às {{hora}} ({{servicos}}). Motivo: {{motivo}}."),
  owner_reschedule: def("agd_dono_remarcado", "UTILITY", "Remarcado na {{negocio}}: {{cliente}} agora em {{data}} às {{hora}} ({{servicos}})."),
  owner_confirmed: def("agd_dono_confirmado", "UTILITY", "Confirmado na {{negocio}}: {{cliente}} vem {{data}} às {{hora}}."),
  daily_summary: def("agd_resumo_dia", "UTILITY", "Bom dia! Hoje na {{negocio}}: {{quantidade}} atendimentos, previsão de {{valor}}. Primeiro horário: {{primeiro}}."),
  owner_weekly_charges: def("agd_dono_a_receber", "UTILITY", "A receber na {{negocio}}: {{valor}} de {{quantidade}} clientes, sendo {{atrasado}} atrasado."),
  charge_before: def("agd_cobranca_amanha", "UTILITY", "Oi, {{cliente}}! Passando para lembrar que amanhã ({{vencimento}}) vence o valor de {{valor}} na {{negocio}}.\n\nPix: {{pix}}\n\nObrigado!"),
  charge_due: def("agd_cobranca_hoje", "UTILITY", "Oi, {{cliente}}! Hoje vence o valor de {{valor}} na {{negocio}}. Se já pagou, desconsidere.\n\nPix: {{pix}}\n\nObrigado!"),
  charge_overdue: def("agd_cobranca_atrasada", "UTILITY", "Oi, {{cliente}}, tudo bem? Ficou em aberto {{valor}} na {{negocio}} (venceu em {{vencimento}}).\n\nPix: {{pix}}\n\nObrigado!"),
  charge_nodate: def("agd_cobranca_aberto", "UTILITY", "Oi, {{cliente}}! Ficou em aberto {{valor}} do seu atendimento na {{negocio}}.\n\nPix: {{pix}}\n\nObrigado!"),
  charge_now: def("agd_cobranca_agora", "UTILITY", "Oi, {{cliente}}! Ficou em aberto {{valor}} na {{negocio}}.\n\nPix: {{pix}}\n\nObrigado!"),
};

/** Valor de variável aceito pela Meta: sem quebra de linha, sem 4+ espaços seguidos e nunca vazio. */
export function cleanParam(v: unknown): string {
  const s = String(v ?? "").replace(/[\n\r\t]+/g, " ").replace(/ {4,}/g, "   ").trim();
  return (s || "-").slice(0, 1000);
}

export type TemplateSend = { name: string; language: string; params: Record<string, string> };

/** Modelo e variáveis para um tipo de mensagem; nulo se o tipo não tem modelo (ex.: resposta). */
export function templateFor(kind: string, vars: Record<string, unknown> | null | undefined): TemplateSend | null {
  const tpl = TEMPLATES[kind];
  if (!tpl || !vars) return null;
  const params = Object.fromEntries(Object.keys(tpl.examples).map((k) => [k, cleanParam(k === "motivo" ? String(vars.motivo ?? "").replace(/^\s*Motivo:\s*/, "") || "não informado" : vars[k])]));
  return { name: tpl.name, language: TEMPLATE_LANGUAGE, params };
}

/** Texto final do modelo (para o histórico e para o botão de enviar pelo wa.me). */
export function renderTemplate(t: TemplateSend): string {
  const tpl = Object.values(TEMPLATES).find((x) => x.name === t.name);
  return tpl ? tpl.body.replace(/\{\{(\w+)\}\}/g, (_, k: string) => t.params[k] ?? "") : "";
}
