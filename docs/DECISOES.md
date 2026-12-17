# Decisões de implementação

Registro das escolhas que não estavam definidas no SDD nem no prompt (ou que os ajustam).
Regra usada: a opção mais simples que atende aos requisitos.

| # | Decisão | Por quê | Fase |
|---|---------|---------|------|
| D-01 | Nome provisório do produto: **Agendinha** (nome do projeto). Fica só em `src/i18n/pt-BR.ts` (`brand.name`). | O SDD deixa nome e domínio em aberto (§11). Trocar é editar uma linha. | 0 |
| D-02 | Next.js **16.5** (App Router), React 19, Tailwind 4, Vitest 5. Playwright fixado em **1.63.0**. | Versões atuais em dez/2026. O Playwright foi fixado na versão cujo Chromium estava disponível no ambiente de desenvolvimento; pode subir sem mudar os testes. | 0 |
| D-03 | **Cache Components desligado** (`cacheComponents` fora do `next.config.ts`). Páginas com dados são dinâmicas. | Toda página depende do negócio e da sessão; o modelo de cache novo exigiria `Suspense`/`use cache` em tudo sem ganho real agora. Dá para ligar depois na página pública (RNF-01). | 0 |
| D-04 | **Drizzle ORM** (não Prisma), migrações SQL versionadas em `drizzle/`. | SQL explícito e migrações à mão no mesmo fluxo (RLS, restrição de exclusão, funções), sem motor binário. | 0 |
| D-05 | **Dois papéis no banco**: `DATABASE_ADMIN_URL` (dono das tabelas, só roda migrações) e `DATABASE_URL` (`agendinha_app`: sem BYPASSRLS, não é dono de nada). RLS **ENABLE + FORCE** em toda tabela com `tenant_id`; a política compara com `app.tenant_id`, definido com `set_config(..., true)` só para a transação. O único caminho para dados de negócio é `withTenant(tenantId, fn)`. | Isolamento “impossível por construção” (RNF-05): sem o contexto, o banco não devolve nenhuma linha e recusa gravações. O teste `rls-coverage` falha se uma tabela nova com `tenant_id` ficar sem RLS. | 0 |
| D-06 | Relações entre tabelas de negócio usam **FK composta `(tenant_id, id)`**. | Mesmo conhecendo um UUID de outro negócio, não é possível apontar para ele (FKs não passam por RLS). | 0 |
| D-07 | Fila de jobs com **pg-boss** (no próprio Postgres, schema `pgboss`), não BullMQ + Redis. | Um container a menos para operar e fazer backup; atende a volume da 1.0 (RNF-03). A idempotência dos envios (Fase 2) fica numa chave única da tabela de mensagens, não na fila. | 0 |
| D-08 | Slugs reservados além da lista do SDD: `mcp`, `oauth`, `.well-known`, `manifest`, `sw`, `favicon`, `robots`, `sitemap`, `sobre`, `como-funciona`, `logout`. | Rotas técnicas que a plataforma vai usar (MCP/OAuth na Fase 2, PWA na Fase 1). | 0 |
| D-09 | **Rate limit no Postgres** (tabela `rate_limit_hits`, janela deslizante) para login, cadastro e verificação de slug. | Sem Redis (D-07). A limpeza roda no job de manutenção a cada 15 min. | 0 |
| D-10 | **Sessão própria**: token aleatório de 256 bits em cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` em produção); no banco fica só o SHA-256. Senhas com **Argon2id** (parâmetros OWASP). Sem NextAuth/Auth.js. | Menos dependências e controle total do vínculo sessão → negócio ativo. O OAuth do conector MCP (Fase 2) vai usar a mesma conta. As Server Actions do Next já conferem a origem (CSRF). | 0 |
| D-11 | Jornada guardada como **intervalos por dia da semana** (minutos desde meia-noite no fuso do negócio). A pausa é o espaço entre dois intervalos (ex.: 09:00–12:00 e 13:00–19:00). | Modelo mais simples que cobre jornada + pausas, inclusive várias pausas. O editor da Fase 1 mostra como “pausa”. | 0 |
| D-12 | Agendamento guarda `ends_at` (fim do serviço) e `block_ends_at` (fim + buffer). A restrição de exclusão usa `[starts_at, block_ends_at)` por profissional e ignora **cancelados** e excluídos. “Faltou” continua ocupando o horário. | Buffer também bloqueia a agenda; horários encostados são permitidos. | 0 |
| D-13 | `tenant_slug_history` **sem RLS**. | É tabela de roteamento (slug antigo → atual), lida antes de saber o negócio, e só contém slugs públicos. Está como exceção explícita no teste de cobertura. | 0 |
| D-14 | Slug antigo redireciona com **308** (`permanentRedirect` do Next) na página e **301** na API pública. | 308 é o redirecionamento permanente do framework; navegadores e buscadores tratam como 301. | 0 |
| D-15 | Comissão em **pontos-base inteiros** (`4000` = 40,00%); dinheiro em centavos. | Sem ponto flutuante em dinheiro (SDD §8). | 0 |
| D-16 | Valores de enum no banco em inglês (`confirmed`, `no_show`…); o que aparece na tela vem do arquivo de tradução. | Código e banco num idioma só; interface 100% pt-BR (RNF-11). | 0 |
| D-17 | O **dono vira o primeiro profissional** do negócio no cadastro. | Persona principal atende sozinha (SDD §4). Dá para desativar na Fase 1. | 0 |
| D-18 | Worker e scripts rodam com **tsx** (TypeScript direto, sem etapa de compilação) na imagem `tools`. | Simples; se o consumo de memória pesar, trocar por um bundle. | 0 |
| D-19 | Seed usa senhas de desenvolvimento fixas (`senha12345`, `admin12345`), sobrescrevíveis por `SEED_PASSWORD`/`ADMIN_PASSWORD`. Sem fotos reais: a página mostra a inicial do serviço. Em produção, use `pnpm admin:create` em vez do seed. | Testes locais previsíveis; upload de fotos entra na Fase 1. | 0 |
| D-20 | **Paleta da plataforma tirada de mozzatech.com.br** (pedido do João): fundo `#14151c`, superfície `#1c1d26`, destaque azul `#2f80ff`, títulos em **Space Grotesk** e texto em **Inter** (via `@fontsource`, sem buscar no Google no build). Tem **tema claro e escuro**: segue o celular por padrão e o botão sol/lua alterna e lembra a escolha (`localStorage`). O painel, o login, o admin e a página de venda usam o azul da plataforma; a página pública de cada negócio usa a cor do negócio. | Identidade do João; SDD §10 pede tema claro/escuro. | 0 |

| D-21 | **Contraste automático da cor de destaque** (`src/lib/color.ts`): a partir da cor escolhida, o sistema deriva o tom do botão (texto branco ≥ 4,5:1) e o tom de texto para o tema claro e para o escuro. Coberto por testes com cores difíceis (amarelo, verde-limão, branco, preto). | RNF-08 sem depender da cor que o negócio escolher. | 0 |

## Pendências conhecidas (para revisar nas próximas fases)

- **E-mail transacional** (recuperar senha, alertas) ainda não existe: entra junto com as notificações (Fase 2).
- **2FA opcional** (SDD §10) ficou para a Fase 4, junto com o restante de segurança (RNF-06).
