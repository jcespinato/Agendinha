/**
 * Dados da empresa dona da plataforma, usados nos documentos legais e no rodapé.
 * Tudo que estiver como "[PREENCHER]" precisa ser preenchido antes de publicar.
 *
 * Enquanto houver campo pendente, o rodapé esconde a linha de razão social/CNPJ/endereço
 * e as páginas legais mostram um aviso de rascunho (ver `empresaPendente`).
 */
export const PREENCHER = "[PREENCHER]";

export const EMPRESA = {
  razaoSocial: PREENCHER,
  nomeFantasia: "Agendinha", // o mesmo de src/i18n/pt-BR.ts (brand.name)
  cnpj: PREENCHER,
  endereco: PREENCHER, // rua, número, bairro, cidade/UF, CEP
  emailContato: PREENCHER,
  telefone: PREENCHER, // telefone ou WhatsApp de suporte
  encarregado: {
    nome: PREENCHER, // ou o mesmo responsável do contato
    email: PREENCHER, // e-mail para pedidos de titulares (LGPD art. 41)
  },
  foro: PREENCHER, // comarca do foro dos Termos de Uso (ex.: "São Paulo/SP")
} as const;

/**
 * Versão e data dos documentos legais. Ao mudar o texto dos Termos ou da Política,
 * suba a versão: ela fica gravada no aceite de cada conta (`users.terms_version`).
 */
export const DOCUMENTOS_LEGAIS = {
  versao: "2026-12-17",
  atualizadoEm: "17 de dezembro de 2026",
} as const;

/** true se algum dado obrigatório da empresa ainda está como [PREENCHER]. */
export function empresaPendente(): boolean {
  const { encarregado, ...resto } = EMPRESA;
  return [...Object.values(resto), ...Object.values(encarregado)].includes(PREENCHER);
}
