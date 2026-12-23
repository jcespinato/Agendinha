# Mozzagenda

Plataforma de agendamento online da Mozzatech para salões, barbearias, manicures e prestadores de serviço.
Um único sistema e um único domínio atendem todos os negócios, separados pelo caminho:

| Endereço | O que é |
|----------|---------|
| `mozzagenda.com.br/<slug>` | Página pública do negócio (ex.: `/barbeariajoao`) |
| `mozzagenda.com.br/app` | Painel do empreendedor |
| `mozzagenda.com.br/admin` | Painel do dono da plataforma |
| `mozzagenda.com.br/mcp` | Conector MCP para apps de IA (login OAuth pela conta do painel) |

- Especificação: SDD “Plataforma de agendamento multi-negócio”.
- Plano por fase e status: [docs/PLANO.md](docs/PLANO.md).
- Decisões tomadas durante a implementação: [docs/DECISOES.md](docs/DECISOES.md).

> **Status:** fases 0 a 5 concluídas (agendamento, painel, WhatsApp, financeiro, mensalidade, crescimento) e os ajustes pedidos depois (D-42 a D-44 em `docs/DECISOES.md`). Pronto para ir para uma VPS.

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
| <http://localhost:3000/admin> | Dono da plataforma | `admin@exemplo.com.br` / `admin12345` |

As senhas podem ser trocadas com `SEED_PASSWORD` e `ADMIN_PASSWORD` no `.env`.

## Cadastrar um empreendimento (dono da plataforma)

1. Entre em `/admin` com a conta de dono da plataforma.
2. **+ Novo empreendimento**: nome, WhatsApp, cor, logo, endereço da página (`/slug`), os serviços (nome, categoria, duração, preço e foto) e o acesso do dono ao painel.
3. Ao salvar, a página `/<slug>` já fica no ar. Em **Gerenciar** dá para editar os dados, trocar fotos, mudar preços, ocultar ou excluir serviços e copiar o link para mandar ao cliente.
4. O dono do negócio entra em `/login` e cuida do resto no painel: agenda, serviços, equipe (com foto e horário de cada profissional), clientes, financeiro, estatísticas e cupons.

Como o cliente agenda: cadastro com nome e WhatsApp → foto do profissional (só se houver mais de um) → serviços → dia → horário → confirmação. O cliente desmarca pelo link até 1 dia antes; depois disso, só o painel.

O auto-cadastro público fica fechado enquanto `SIGNUP_OPEN=false`; a página inicial é só a apresentação, com botões para o WhatsApp comercial (`CONTACT_WHATSAPP`).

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

## Onde ficam as configurações

| O quê | Onde |
|-------|------|
| Variáveis de ambiente (banco, URL pública, preço, trial, senhas do seed) | `.env` (modelo completo em `.env.example`) |
| Textos da interface (pt-BR) e nome do produto | `src/i18n/pt-BR.ts` |
| Cores, fontes e visual base | `src/app/globals.css` (a cor de cada negócio vem do banco: `tenants.primary_color`) |
| Slugs reservados | `src/lib/slug.ts` |
| Modelo de dados | `src/db/schema.ts` + migrações em `drizzle/` (RLS e restrições em `drizzle/0001_rls_and_constraints.sql`) |
| Fila de jobs e agendas (cron) | `src/jobs/queue.ts` e `src/jobs/worker.ts` |
| Configurações de cada negócio (políticas de agendamento, cores, textos, mensagens automáticas) | No banco, editáveis pelo painel (`/app/configuracoes` e `/app/automacoes`) |

## Estrutura

```
src/
  app/                 rotas (página pública [slug], /app, /admin, /login, /cadastro, /api/v1)
  components/          interface (ui, booking = página do cliente, panel = painel, admin, auth, theme)
  db/                  schema Drizzle e cliente (withTenant)
  i18n/                textos pt-BR
  jobs/                fila (pg-boss) e worker
  lib/                 funções puras: motor de horários (slots), slug, telefone E.164, datas/fuso, dinheiro
  server/              regras de negócio (booking, team, finance, growth, messaging…), repositórios, server actions
    whatsapp/          interface do provedor (Evolution API ou simulado)
    mcp/               conector MCP + OAuth
    billing/           mensalidade da plataforma
drizzle/               migrações versionadas
scripts/               migrate, seed, reset-db, create-admin
tests/unit|integration|e2e
docs/                  PLANO.md e DECISOES.md
```

## WhatsApp

As mensagens (confirmação, lembrete, pós-atendimento, envio em massa) passam pela interface `src/server/whatsapp/provider.ts`.

- `WHATSAPP_PROVIDER=cloud`: **WhatsApp oficial da Meta**, um número para todos os negócios, com modelos aprovados. Passo a passo completo em [docs/WHATSAPP-OFICIAL.md](docs/WHATSAPP-OFICIAL.md).
- `WHATSAPP_PROVIDER=memory`: simulado, nada sai de verdade (padrão no desenvolvimento).
- `WHATSAPP_PROVIDER=evolution`: usa um gateway [Evolution API](https://github.com/EvolutionAPI/evolution-api) em `EVOLUTION_API_URL` com `EVOLUTION_API_KEY`. O empreendedor conecta o número escaneando o QR code no painel. O gateway não vem no compose: suba-o à parte e preencha as duas variáveis.

## Conector MCP

Fica em `APP_URL/mcp` (HTTP streamable), com login OAuth 2.1 + PKCE pela conta do painel. O dono do negócio adiciona esse endereço como conector no app de IA e passa a consultar e marcar horários conversando.

## Deploy numa VPS

Alvo: Ubuntu 24.04, 2 vCPU / 4 GB, região Brasil. O HTTPS sai sozinho (Caddy + Let's Encrypt).

1. No painel do seu domínio, crie um registro **A** apontando (ex.: `mozzagenda.com.br`) para o IP da VPS.
2. Entre na VPS por SSH e rode:

   ```bash
   git clone https://github.com/jcespinato/Agendinha.git agendinha && cd agendinha
   sudo bash deploy/instalar.sh
   ```

   O script instala o Docker, pergunta o domínio e o WhatsApp comercial, gera senhas aleatórias no `.env` (que fica só na VPS), libera no firewall só a porta do SSH (a que o servidor usa, como a 22022 da HostGator), 80 e 443, sobe tudo e cria a sua conta do `/admin`. Os negócios de exemplo **não** são criados em produção.
3. Abra `https://SEU-DOMINIO/admin` e cadastre os empreendimentos.

Trocar a senha do `/admin` (sem ela aparecer na tela): `bash deploy/senha-admin.sh`.

Atualizar para a última versão (depois de cada mudança enviada ao GitHub): `sudo bash deploy/atualizar.sh`. As migrações rodam sozinhas e os dados ficam intactos.

Na hora de contratar a VPS, escolha Ubuntu (22.04 ou 24.04) **sem painel** (cPanel/Plesk ocupam as portas 80 e 443, que o Caddy usa para o HTTPS).

### Backup

Ligar o backup automático (uma vez só): `bash deploy/ativar-backup.sh`. Ele faz um backup na hora e agenda um por dia às 3h, com 14 dias guardados em `/var/backups/agendinha` (o banco inteiro, fotos incluídas, e uma cópia do `.env`). Todo domingo às 4h ele testa se o backup restaura. O registro fica em `/var/log/agendinha-backup.log`.

#### Cópia no Google Drive

Assim os dados sobrevivem mesmo se a VPS sumir. As senhas do `.env` **não** vão para o Drive: guarde uma cópia do `.env` num lugar seguro seu.

1. No seu computador (Windows), abra o PowerShell e instale o rclone: `winget install Rclone.Rclone`. Feche e abra o PowerShell de novo.
2. Na VPS: `bash deploy/conectar-google-drive.sh`. Ele pede um texto.
3. No PowerShell do computador: `rclone authorize "drive"`. Abre o navegador: entre na conta Google e autorize. O PowerShell mostra um texto entre `--->` e `<---End paste`, que começa com `{"access_token"`.
4. Copie esse texto inteiro e cole na VPS. Pronto: a cópia diária vai para a pasta **Mozzagenda-backups** do Drive, com 30 dias guardados.

Restaurar um backup (substitui os dados atuais):

```bash
docker compose exec -T db pg_restore -U agendinha_owner -d agendinha --clean --if-exists < /var/backups/agendinha/agendinha-AAAA-MM-DD.dump
```

### Desligar a VPS e voltar depois

Passo a passo em [docs/VOLTAR-AO-AR.md](docs/VOLTAR-AO-AR.md): o que salvar antes de cancelar a VPS e como subir tudo numa nova com `sudo bash deploy/voltar-ao-ar.sh /root/mozzagenda-backup`.

### Alertas

- **Site fora do ar:** crie uma conta grátis no [UptimeRobot](https://uptimerobot.com), adicione um monitor HTTP para `https://SEU-DOMINIO/api/health` a cada 5 minutos e instale o app deles no celular para receber o aviso.
- **Erro no sistema:** instale o app **ntfy** no celular, assine um tópico com nome difícil (ex.: `mozzagenda-erros-7k2p9`) e coloque no `.env` da VPS `ERROR_WEBHOOK_URL=https://ntfy.sh/mozzagenda-erros-7k2p9`. Depois rode `bash deploy/atualizar.sh`. Cada erro do servidor vira uma notificação no seu celular. Também aceita um webhook do Discord.

O banco e o app escutam só em `127.0.0.1`; quem atende a internet é o Caddy (`docker-compose.prod.yml`).
