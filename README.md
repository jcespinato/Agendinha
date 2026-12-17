# Agendinha

Plataforma SaaS de agendamento para pequenos empreendedores (barbeiros, manicures, prestadores de serviço).
Um único sistema e um único domínio atendem todos os negócios, separados pelo caminho:

| Endereço | O que é |
|----------|---------|
| `EXEMPLO.COM.BR/<slug>` | Página pública do negócio (ex.: `/barbeariajoao`) |
| `EXEMPLO.COM.BR/app` | Painel do empreendedor |
| `EXEMPLO.COM.BR/admin` | Painel do dono da plataforma |
| `EXEMPLO.COM.BR/mcp` | Servidor MCP para o Muse da Meta (Fase 2) |

- Especificação: SDD “Plataforma de agendamento multi-negócio”.
- Plano por fase e status: [docs/PLANO.md](docs/PLANO.md).
- Decisões tomadas durante a implementação: [docs/DECISOES.md](docs/DECISOES.md).

> **Status:** Fase 0 (Fundação) concluída. Página pública ainda sem o fluxo de agendamento (Fase 1), WhatsApp e conector MCP ainda não implementados (Fase 2).

---

## Stack

Next.js 16 (App Router) + TypeScript + Tailwind 4 · PostgreSQL 16 com Row Level Security · Drizzle ORM (migrações em `drizzle/`) · pg-boss (fila de jobs no próprio Postgres) · Vitest + Playwright · Docker Compose.

## Rodar localmente

### Opção A: tudo no Docker (mais simples)

Pré-requisito: Docker com o plugin Compose.

```bash
cp .env.example .env          # troque as senhas
docker compose up -d --build  # sobe db, migrate (aplica migrações), web e worker
docker compose run --rm migrate pnpm db:seed   # dados de exemplo (opcional)
```

Abra <http://localhost:3000>.

### Opção B: Node no seu computador + Postgres

Pré-requisitos: Node 22+, pnpm 10 (`corepack enable`), PostgreSQL 16.

1. Crie o usuário dono e os bancos (uma vez):

   ```sql
   create role agendinha_owner login password 'troque-esta-senha' createdb createrole;
   create database agendinha owner agendinha_owner;
   create database agendinha_test owner agendinha_owner;
   ```

   > Ou suba só o banco do compose: `docker compose up -d db` (o usuário do compose já tem os poderes necessários).

2. Configure e rode:

   ```bash
   cp .env.example .env     # ajuste DATABASE_ADMIN_URL e DATABASE_URL
   pnpm install
   pnpm db:migrate          # aplica migrações e cria o papel agendinha_app (sem BYPASSRLS)
   pnpm db:seed             # 2 negócios de exemplo + super-admin
   pnpm dev                 # http://localhost:3000
   pnpm worker              # em outro terminal: processa a fila de jobs
   ```

### Dados de exemplo (seed)

`pnpm db:seed` apaga e recria os dois negócios de exemplo (pode rodar quantas vezes quiser):

| Página | Negócio | Login do painel |
|--------|---------|-----------------|
| <http://localhost:3000/barbeariajoao> | Barbearia do João: 3 profissionais (João, Pedro, Rafael), 8 serviços, 14 clientes, ~640 agendamentos de 30 dias atrás a 14 dias à frente | `joao@barbeariajoao.com.br` / `senha12345` |
| <http://localhost:3000/luciaranails> | Lúcia Ra Nails: 1 profissional, 6 serviços (Pé e Mão Tradicional 2h, Alongamento em gel 3h…), 9 clientes, ~120 agendamentos | `lucia@luciaranails.com.br` / `senha12345` |
| <http://localhost:3000/admin> | Dono da plataforma | `admin@exemplo.com.br` / valor de `ADMIN_PASSWORD` no `.env` |

As senhas vêm do `.env`: `SEED_PASSWORD` (donos dos negócios) e `ADMIN_PASSWORD` (super-admin). Se a variável ficar vazia, valem `senha12345` e `admin12345`. Os testes E2E leem o mesmo `.env`.

## Testes

```bash
pnpm lint
pnpm typecheck
pnpm test              # unitários + integração (usa o banco agendinha_test, recriado a cada execução)
pnpm build && pnpm test:e2e   # ponta a ponta no celular (Pixel 7) contra o banco do .env, repovoado pelo seed
```

O que os testes de integração garantem hoje:

- **Isolamento entre negócios** (`tests/integration/tenant-isolation.test.ts`): em **todas** as tabelas com RLS, o negócio A não lê, não altera, não apaga e não grava dados do B; sem contexto de negócio o banco não devolve nada.
- **Cobertura de RLS** (`rls-coverage.test.ts`): falha se uma tabela nova com `tenant_id` não tiver RLS forçado; confere que o papel da aplicação não tem BYPASSRLS.
- **Cada rota da API** (`route-isolation.test.ts`): matriz obrigatória; uma rota nova fora da matriz faz o teste falhar.
- **Sem conflito de horário** (`no-overlap.test.ts`): restrição de exclusão no banco, buffer, cancelamento libera, e 10 reservas simultâneas no mesmo horário → só 1 confirma.
- **LGPD** (`route-isolation.test.ts`): exportar e anonimizar cliente só no próprio negócio, só dono/gerente, com confirmação; a anonimização limpa também o log de auditoria.

E os E2E de `tests/e2e/legal.spec.ts` conferem as páginas legais, os links no rodapé, o aceite no cadastro, que nenhuma página pública cria cookie, `robots.txt`, `sitemap.xml` e os cabeçalhos de segurança.

## Onde ficam as configurações

| O quê | Onde |
|-------|------|
| Variáveis de ambiente (banco, URL pública, preço, trial, senhas do seed) | `.env` (modelo completo em `.env.example`) |
| Textos da interface (pt-BR) e nome do produto | `src/i18n/pt-BR.ts` |
| **Dados da empresa** (razão social, CNPJ, endereço, DPO) e versão dos documentos legais | `src/config/empresa.ts` (campos `[PREENCHER]`) |
| Política de Privacidade, Termos de Uso, Política de Cookies | `src/app/privacidade`, `src/app/termos`, `src/app/cookies` · inventário de dados em [docs/LGPD.md](docs/LGPD.md) |
| Cabeçalhos de segurança | `next.config.ts` (aplicados) e [docs/SEGURANCA.md](docs/SEGURANCA.md) (CSP e HSTS sugeridos) |
| Cores, fontes e visual base | `src/app/globals.css` (a cor de cada negócio vem do banco: `tenants.primary_color`) |
| Slugs reservados | `src/lib/slug.ts` |
| Modelo de dados | `src/db/schema.ts` + migrações em `drizzle/` (RLS e restrições em `drizzle/0001_rls_and_constraints.sql`) |
| Fila de jobs e agendas (cron) | `src/jobs/queue.ts` e `src/jobs/worker.ts` |
| Configurações de cada negócio (políticas de agendamento, cores, textos) | No banco, editáveis pelo painel (telas na Fase 1) |

## Estrutura

```
src/
  app/                 rotas (página pública [slug], /app, /admin, /login, /cadastro, /api/v1,
                       /privacidade, /termos, /cookies, robots.txt, sitemap.xml)
  components/          interface (ui, painel, admin, auth, legal)
  config/              dados da empresa para os documentos legais
  db/                  schema Drizzle e cliente (withTenant)
  i18n/                textos pt-BR
  jobs/                fila (pg-boss) e worker
  lib/                 slug, telefone E.164, datas/fuso
  server/              autenticação, sessões, negócios, repositórios, server actions
drizzle/               migrações versionadas
scripts/               migrate, seed, reset-db, create-admin
tests/unit|integration|e2e
docs/                  PLANO.md, DECISOES.md, LGPD.md e SEGURANCA.md
```

## Conectar o WhatsApp de teste

*Disponível na Fase 2.* O plano: o compose ganha um container do gateway de código aberto (Evolution API), e no painel em **Configurações → WhatsApp** o empreendedor escaneia o QR code com o celular. Esta seção vai trazer o passo a passo com um número de teste.

## Testar o conector MCP (Muse)

*Disponível na Fase 2.* O servidor MCP ficará em `/mcp` (HTTP streamable) com login OAuth 2.1 + PKCE pela conta do painel. Esta seção vai explicar como testar com o MCP Inspector e com o Muse.

## Deploy numa VPS

Testado como alvo: Ubuntu 24.04, 2 vCPU / 4 GB, região Brasil.

1. Instale Docker: `curl -fsSL https://get.docker.com | sh`.
2. Aponte o DNS do domínio (registro A) para o IP da VPS.
3. Clone o repositório e crie o `.env`:

   ```bash
   cp .env.example .env
   # Troque TODAS as senhas (POSTGRES_PASSWORD, APP_DB_PASSWORD) por valores longos e aleatórios:
   #   openssl rand -base64 32
   # APP_URL=https://exemplo.com.br
   ```

4. Suba: `docker compose up -d --build`.
5. Crie a sua conta de dono da plataforma (não use o seed em produção):

   ```bash
   docker compose run --rm migrate pnpm admin:create voce@exemplo.com.br "uma-senha-forte" "Seu nome"
   ```

6. HTTPS com Caddy (certificado automático). Instale o Caddy e use este `/etc/caddy/Caddyfile`:

   ```
   exemplo.com.br, www.exemplo.com.br {
     encode zstd gzip
     reverse_proxy 127.0.0.1:3000
   }
   ```

   O banco fica exposto só em `127.0.0.1`. Libere no firewall apenas as portas 22, 80 e 443.
   Depois de confirmar o HTTPS, veja o HSTS sugerido em [docs/SEGURANCA.md](docs/SEGURANCA.md).

   Antes de abrir ao público: preencha `src/config/empresa.ts` e passe os documentos legais por revisão jurídica.

7. Atualizar: `git pull && docker compose up -d --build` (as migrações rodam sozinhas no serviço `migrate`).

8. Backup diário (até a Fase 4 automatizar com retenção e teste de restauração):

   ```bash
   # crontab -e
   0 3 * * * cd /caminho/agendinha && docker compose exec -T db pg_dump -U agendinha_owner -Fc agendinha > /backups/agendinha-$(date +\%F).dump
   ```
