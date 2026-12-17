# Plano de implementação

Fonte da verdade: `SDD - Plataforma de agendamento multi-negócio` (17/12/2026) + o prompt de implementação do João.
Quando os dois divergem, vale o prompt. Decisões tomadas fora deles ficam em [DECISOES.md](./DECISOES.md).

Legenda: ✅ feito · 🔄 em andamento · ⬜ a fazer · ⏸️ adiado (com motivo)

Ao fim de cada fase: lint, typecheck e todos os testes; relatório dos critérios de aceite; **parar para revisão**.

---

## Fase 0 — Fundação

Critério do SDD: *dois tenants de teste sem vazamento de dados*.

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 0.1 | Projeto Next.js 16 (App Router) + TypeScript + Tailwind 4, ESLint, scripts `lint`/`typecheck`/`test` | Stack (§10) | ✅ |
| 0.2 | PostgreSQL + Drizzle ORM com migrações versionadas (`drizzle/`) e script `db:migrate` | §8, §10 | ✅ |
| 0.3 | Papéis do banco: `owner` (migrações) e `app` (sem BYPASSRLS); RLS **FORCE** em toda tabela com `tenant_id`; política por `app.tenant_id` da transação; helper `withTenant()` | RNF-05, §7.3 | ✅ |
| 0.4 | Modelo de dados núcleo: tenants, tenant_slug_history, users, sessions, memberships, professionals, working_hours, time_off, service_categories, services, professional_services, customers, appointments, appointment_items, audit_log | §8 | ✅ |
| 0.5 | Restrição de exclusão (btree_gist) por profissional + intervalo em `appointments` | §7.6, RF-04 | ✅ |
| 0.6 | Utilitários: slug (3–30, reservados), telefone E.164, datas UTC ↔ fuso do negócio | §7.2, RNF-09 | ✅ |
| 0.7 | Autenticação do painel: e-mail + senha (Argon2id), sessão em cookie HttpOnly/SameSite, rate limit de login, logout | RNF-06, §10 | ✅ |
| 0.8 | Auto-cadastro mínimo (`/cadastro`): cria usuário + negócio em trial de 7 dias com slug validado em tempo real | RF-35 (parcial), RF-31 | ✅ |
| 0.9 | `/admin`: listar, criar, suspender e reativar negócios; validação de slug e reservados | RF-31 | ✅ |
| 0.10 | Roteamento por caminho: `/<slug>` (página pública base), `/app` (painel, escolha de negócio), `/admin`; 301 do slug antigo por 90 dias | §7.1, §7.2 | ✅ |
| 0.11 | Textos em `src/i18n/pt-BR.ts`; visual base (fundo claro, cor de destaque por negócio, cartões arredondados, serifada nos títulos) | RNF-11, §3 | ✅ |
| 0.12 | Fila de jobs (pg-boss) + processo `worker` com job de saúde | §7.5 | ✅ |
| 0.13 | Seed: Barbearia do João (3 profissionais) e Lúcia Ra Nails (1 profissional), serviços, clientes e agendamentos | prompt | ✅ |
| 0.14 | Testes: unitários (slug, telefone, datas), integração de RLS (A não lê/altera/insere em B em todas as tabelas), exclusão de horário, isolamento por rota (matriz obrigatória para cada rota da API), E2E mobile de fumaça | RNF-05, §11 | ✅ |
| 0.15 | Docker: `Dockerfile` + `docker-compose.yml` (postgres, migrate, web, worker); `.env.example` completo. Imagens `web` e `tools` construídas e testadas com migração + seed | prompt | ✅ |
| 0.16 | CI (GitHub Actions): lint, typecheck, unit/integração, E2E (arquivo pronto; roda quando o repositório estiver no GitHub) | §10 | ✅ |
| 0.17 | README em português, docs/DECISOES.md | prompt | ✅ |

## Fase 1 — Núcleo de agendamento

Critério do SDD: *reserva ponta a ponta sem conflito sob teste de concorrência*.

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 1.1 | Motor de horários livres: jornada, pausas, folgas/bloqueios, buffer, vários serviços somados, passo de 15 min, antecedência mínima e janela máxima, fuso/horário de verão; < 200 ms | RF-04, RF-05, RNF-01 | ⬜ |
| 1.2 | Disponibilidade por dia para o calendário (livre p/ qualquer serviço · só curtos · cheio · sem expediente) e por serviço (“Sem horário neste dia”) | RF-36, RF-37 | ⬜ |
| 1.3 | Página pública completa: cabeçalho (logo, capa, nome, Entrar), endereço/mapa, horário, redes, “Fale no WhatsApp”, serviços por categoria com foto, SEO/OG/LocalBusiness | RF-01, RF-02, RNF-12 | ⬜ |
| 1.4 | Fluxo de 4 passos numa página com barra de progresso: data → serviço(s) + profissional/“qualquer” → horário → confirmação | RF-03, §5.1 | ⬜ |
| 1.5 | Identificação do cliente por WhatsApp com código de 6 dígitos (sem senha); cadastro com nome; consentimento LGPD | RF-06, RF-40, RNF-07 | ⬜ |
| 1.6 | Criação da reserva em transação, idempotência, conflito → sugestão dos próximos horários; rate limit por IP/telefone | §9, RF-04 | ⬜ |
| 1.7 | Tela de sucesso com `.ics` e link `/<slug>/meu-horario/<token>` (token 128 bits) para cancelar/remarcar respeitando antecedência | RF-07, RF-08 | ⬜ |
| 1.8 | Área do cliente (“Entrar”): próximos horários, histórico, cancelar/remarcar | RF-40 | ⬜ |
| 1.9 | PWA (manifest por negócio, service worker, botão “Instalar app”), botão “Loja” (vitrine simples), rodapé “Quer uma agenda como esta? Crie a sua” | RNF-04, RF-38, RF-39 | ⬜ |
| 1.10 | Painel: Início, Agenda dia/semana/mês por profissional com arrastar e soltar, criar manual, mudar status, bloquear horários | RF-12–RF-15, §5.2 | ⬜ |
| 1.11 | Painel: Agendamentos (lista filtrável), cadastros de serviços, categorias, equipe (jornada, pausas, comissão, acesso), regras de agendamento, aparência da página com prévia | RF-18, RF-19, §5.5 | ⬜ |
| 1.12 | Clientes: ficha, histórico, faltas, etiquetas, 3 faltas → “atenção”, importar/exportar CSV | RF-20 | ⬜ |
| 1.13 | Assistente de onboarding de 5 passos com modelos de serviços (barbearia/manicure), QR code e texto para a bio | RF-35 | ⬜ |
| 1.14 | Testes: horários livres (todos os casos), concorrência (2 clientes no mesmo horário → 1 confirma), isolamento por rota, E2E mobile do fluxo do cliente e do painel | §11 | ⬜ |

## Fase 2 — Relacionamento, WhatsApp e MCP

Critério do SDD: *lembrete entregue e confirmação refletida na agenda*.

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 2.1 | Interface `WhatsAppProvider` + implementação Evolution API (container, uma sessão por negócio, QR code no painel, status conectado/desconectado/expirado, alerta) + provider de teste em memória | §5.3, decisão 7 | ⬜ |
| 2.2 | Fila de envio: limites por hora/dia, intervalo aleatório, silêncio 21h–8h (exceto avisos ao dono, configurável), 1 cobrança/dia/cliente, opt-out “SAIR”, retentativas, registro em `messages` com status e custo | §5.3, RF-47 | ⬜ |
| 2.3 | Fallback sem conexão: botões wa.me com texto pronto | §5.3 | ⬜ |
| 2.4 | Automações: aviso ao dono (novo/cancelado/remarcado/confirmado), confirmação ao cliente, lembretes 24h e 2h com Confirmar/Cancelar (respostas atualizam a agenda), pós-atendimento, falta, sumido, aniversário, resumo do dia | RF-16, RF-26, RF-41, RF-42, RF-27, RF-28 | ⬜ |
| 2.5 | Central de automações: liga/desliga, texto com variáveis, horário de envio, histórico de envios e falhas | RF-46 | ⬜ |
| 2.6 | Cancelar e remarcar (painel e cliente) + lista de espera avisada ao liberar horário | RF-08, RF-10 | ⬜ |
| 2.7 | Telas Clientes sumidos (X dias configurável por serviço, “Chamar de volta”) e Desmarcaram/faltaram (motivo, antecedência, “Reagendar”) | RF-43, RF-44 | ⬜ |
| 2.8 | Servidor MCP em `/mcp` (HTTP streamable), OAuth 2.1 + PKCE (metadados, registro dinâmico, consentimento com a conta do painel), token preso ao tenant, revogação, limite por minuto | §5.4, decisão 9 | ⬜ |
| 2.9 | Ferramentas MCP (12) com descrições curtas em pt-BR; gravações em 2 etapas (`confirmar=true`), ambiguidade como erro com opções; histórico com origem “Muse” (`ai_commands`) | §5.4 | ⬜ |
| 2.10 | Tela Configurações → Assistente Muse (passo a passo, status, revogar); interface `AssistantProvider` preparada para o plano B (desligado) | §5.4 | ⬜ |
| 2.11 | Testes: agendamento de lembretes (regras de 24h/2h/3h, silêncio, opt-out), ferramentas MCP (prévia + confirmação + isolamento), falha do WhatsApp não perde agendamento | §11 | ⬜ |

## Fase 3 — Financeiro e estatísticas

Critério do SDD: *fechamento de comissão do mês confere com planilha de teste*.

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 3.1 | Comanda: serviços + produtos + desconto + gorjeta; comissão calculada por item | RF-22 | ⬜ |
| 3.2 | Controle de pagamentos: pago / pago em parte / não pago / cortesia, forma, vários pagamentos, “vai pagar quando”, observação; “Recebeu?” em 1 toque ao concluir | §5.6, decisão 6 | ⬜ |
| 3.3 | Tela A receber (vence hoje, atrasados, sem data, “Cobrar agora”), saldo na ficha do cliente, ícone de pagamento na agenda | §5.6 | ⬜ |
| 3.4 | Cobrança automática por WhatsApp com chave Pix (1 dia antes, no dia, atrasado a cada X dias até N vezes, sem data, aviso ao dono, resumo semanal); desligar por cliente | §5.6 | ⬜ |
| 3.5 | Caixa diário (só pago), despesas, lucro do período | RF-23 | ⬜ |
| 3.6 | Comissões por profissional e relatório de fechamento por período | RF-24 | ⬜ |
| 3.7 | Produtos e estoque com alerta de mínimo; Loja ligada aos produtos | RF-21, RF-38 | ⬜ |
| 3.8 | Estatísticas com período e comparação (todos os indicadores da §5.2), gráficos (linha, mapa de calor, barras), exportação CSV | RF-25, RF-45 | ⬜ |
| 3.9 | Testes: comissões (planilha de referência), pagamentos e saldo, cobranças agendadas | §11 | ⬜ |

## Fase 4 — Plataforma e cobrança da mensalidade

Critério do SDD: *cobrança recorrente real aprovada em produção* (depende das credenciais do gateway; começa com provider manual).

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 4.1 | Interface `BillingProvider` + provider `manual` (marcar pago no /admin); estrutura para gateway brasileiro (Asaas/Mercado Pago) | RF-32, decisão 10 | ⬜ |
| 4.2 | Assinaturas e faturas, trial de 7 dias, job diário de vencimento → inadimplente → bloqueio automático (página pública e painel) | RF-32 | ⬜ |
| 4.3 | /admin: negócios ativos, MRR, churn, uso de mensagens, excluir negócio (exclusão em 90 dias) | RF-31, RF-33 | ⬜ |
| 4.4 | Impersonação para suporte com log de auditoria | RF-34 | ⬜ |
| 4.5 | LGPD: exportar/anonimizar cliente, termos, política de privacidade, aviso de risco do WhatsApp não oficial | RNF-07 | 🔄 adiantado: Política de Privacidade, Termos (com cláusula de operador e risco do WhatsApp), Política de Cookies, aceite gravado com versão, exportar/anonimizar cliente via API, robots/sitemap/canonical, cabeçalhos seguros. Falta: botões no painel (1.12), exclusão em 90 dias, revisão jurídica, dados da empresa |
| 4.6 | Segurança e operação: CSRF, cabeçalhos, anti-robô, logs estruturados, rastreio de erros, backups diários com teste de restauração | RNF-02, RNF-06, RNF-10 | ⬜ |

## Fase 5 — Crescimento

| # | Tarefa | Requisitos | Status |
|---|--------|------------|--------|
| 5.1 | Fidelidade (pontos/carimbos), pacotes e assinatura mensal do cliente | RF-29 | ⬜ |
| 5.2 | Avaliações pós-atendimento e galeria de trabalhos | RF-11, RF-28 | ⬜ |
| 5.3 | Retorno automático por serviço, envio manual em massa respeitando opt-out e limite | RF-27, RF-47 | ⬜ |
| 5.4 | Encaixe fora da grade com aviso de conflito | RF-17 | ⬜ |
| 5.5 | Cupons e promoções de horário vago (F) | RF-30 | ⬜ |

## RNF transversais

| RNF | Onde é tratado |
|-----|----------------|
| RNF-01 Desempenho | 1.1 (meta de tempo do motor), 1.3 (SSR) |
| RNF-02 Disponibilidade/backup | 4.6 |
| RNF-03 Escala | índices por `tenant_id` desde a Fase 0 |
| RNF-04 Mobile/PWA | 0.11, 1.9 |
| RNF-05 Isolamento | 0.3, 0.14 e em toda fase |
| RNF-06 Segurança | 0.7, 4.6 |
| RNF-07 LGPD | 1.5, 4.5 |
| RNF-08 Acessibilidade | 1.3, 1.4 |
| RNF-09 Fuso | 0.6, 1.1 |
| RNF-10 Observabilidade | 4.6 |
| RNF-11 Idioma | 0.11 |
| RNF-12 SEO | 1.3 |
