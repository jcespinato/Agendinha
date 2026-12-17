# LGPD: inventário de dados e manutenção

Referência técnica para manter a [Política de Privacidade](../src/app/privacidade/page.tsx), os
[Termos de Uso](../src/app/termos/page.tsx) e a [Política de Cookies](../src/app/cookies/page.tsx) iguais ao que o
sistema faz. **Os textos são rascunhos e precisam de revisão jurídica.**

## Onde preencher os dados da empresa

`src/config/empresa.ts`: razão social, CNPJ, endereço, contato, encarregado (DPO) e foro. Enquanto houver
`[PREENCHER]`, as páginas legais mostram um aviso de rascunho e o rodapé não mostra a linha de razão social/CNPJ.
Ao mudar o texto de um documento, suba `DOCUMENTOS_LEGAIS.versao`: ela fica gravada no aceite de cada conta.

## Papéis

| Dados | Plataforma é | Controlador |
|-------|--------------|-------------|
| Conta do empreendedor, acessos, auditoria | Controladora | Plataforma |
| Clientes dos negócios (quem agenda) | Operadora | Cada negócio |

## Inventário (o que o código guarda hoje)

| Dado | Onde | Origem | Retenção hoje |
|------|------|--------|---------------|
| Nome, e-mail, WhatsApp, hash da senha (Argon2id) | `users` | `/cadastro`, `/admin`, `admin:create` | Enquanto a conta existir |
| Aceite dos documentos (data + versão) | `users.terms_accepted_at`, `terms_version` | `/cadastro` | Enquanto a conta existir |
| Nome do negócio, slug, telefone, endereço, logo, capa, cor, texto "sobre" | `tenants` | Cadastro / painel | Enquanto a conta existir |
| IP e navegador da sessão | `sessions` | Login / cadastro | Até expirar (30 dias) ou sair; apagado pelo job de manutenção |
| IP e e-mail digitado em tentativas | `rate_limit_hits` | Login, cadastro, verificação de slug | 24 horas |
| Ações no painel (antes/depois) e IP | `audit_log` | Painel / admin | Sem prazo (enquanto a conta existir) |
| Clientes: nome, telefone, e-mail, nascimento, observações, etiquetas, consentimento de mensagens | `customers` | Seed / API (Fase 1: agendamento e painel) | Definido pelo negócio |
| Agendamentos: horários, serviços, valores, observações, motivo de cancelamento | `appointments`, `appointment_items` | Seed / API (Fase 1) | Definido pelo negócio |

Cookies: só `agd_sid` (sessão, necessário). Nenhum localStorage, script, fonte ou pixel de terceiros.

## Direitos do titular: ferramentas

| Pedido | Como atender |
|--------|--------------|
| Acesso / portabilidade de um cliente | `GET /api/v1/customers/{id}/export` (dono ou gerente, logado) devolve JSON para download |
| Eliminação / anonimização de um cliente | `POST /api/v1/customers/{id}/anonymize` com `{"confirmar": true}`: apaga nome, telefone, e-mail, nascimento, observações e etiquetas, limpa observações dos agendamentos e os valores pessoais do log de auditoria; mantém os agendamentos anônimos para estatística. Irreversível |
| Conta do empreendedor | Ainda manual (pelo banco), até existir a tela de conta |

Os botões no painel entram com a ficha do cliente (Fase 1, item 1.12).

## Antes de ligar analytics, pixel ou qualquer script de terceiros

1. Criar o banner de consentimento (Aceitar todos / Recusar / Personalizar), com a escolha em `localStorage` e link
   "Preferências de cookies" no rodapé para mudar depois.
2. Carregar o script **só depois** do consentimento da categoria (estatística ou marketing).
3. Atualizar a tabela da Política de Cookies, a seção de compartilhamento da Política de Privacidade e a versão dos documentos.
4. Acrescentar os domínios na CSP (docs/SEGURANCA.md).

## Pendências

- Exclusão automática em 90 dias após encerramento da conta (prometida nos documentos; hoje é manual) → Fase 4.
- Marco Civil da Internet, art. 15: guardar registros de acesso (data, hora, IP) por 6 meses. Hoje a sessão é apagada ao
  expirar ou ao sair. Validar com o jurídico; se confirmado, criar um registro de acesso com retenção de 6 meses.
- Donos criados pelo `/admin` não têm aceite registrado: pedir o aceite no primeiro login (tela de conta).
- Recuperação de senha e avisos por e-mail (dependem do e-mail transacional, Fase 2).
- Ao ligar WhatsApp, e-mail ou cobrança: atualizar a lista de operadores na Política de Privacidade.
