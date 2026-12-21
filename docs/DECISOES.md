# Decisões de implementação

Registro das escolhas que não estavam definidas no SDD nem no prompt (ou que os ajustam).
Regra usada: a opção mais simples que atende aos requisitos.

| # | Decisão | Por quê | Fase |
|---|---------|---------|------|
| D-01 | Nome provisório do produto: **Mozzagenda** (nome do projeto). Fica só em `src/i18n/pt-BR.ts` (`brand.name`). | O SDD deixa nome e domínio em aberto (§11). Trocar é editar uma linha. | 0 |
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
| D-22 | **Fotos (logo, capa, serviços) guardadas no próprio Postgres** (tabela `media`, com RLS), reduzidas no celular antes do envio e convertidas no servidor para WebP (logo 400px, serviço 800px, sem EXIF). Servidas em `/api/v1/media/{negócio}/{foto}` com cache longo. | Sem disco/volume ou S3 para configurar, e as fotos entram no mesmo backup. Se o volume crescer muito, troca-se por armazenamento S3 sem mudar as telas. | 0+ |
| D-23 | **Auto-cadastro fechado** por padrão (`SIGNUP_OPEN=false`): `/cadastro` mostra “cadastro por convite” e os botões levam ao WhatsApp comercial (`CONTACT_WHATSAPP`). Só o /admin cria empreendimentos, já com serviços, preços e fotos. | Pedido do João: por enquanto, só a apresentação é pública e ele mesmo cadastra os clientes. Reabrir é mudar uma variável. | 0+ |
| D-24 | As páginas dos negócios (`/<slug>`) continuam abrindo pelo link direto, mas não aparecem na página inicial. | Cada empreendedor precisa do link para divulgar; a vitrine pública do site é só a apresentação. | 0+ |
| D-25 | Negócio criado pelo admin já nasce com o dono como profissional, jornada inicial (seg–sex 9h–12h e 13h–18h, sáb 9h–13h) e todos os serviços ligados a ele. | Para o agendamento da Fase 1 funcionar sem configuração extra; tudo editável depois. | 0+ |

## D-27 Área do cliente sem senha, guardada no aparelho

Sem o WhatsApp ligado (Fase 2) não dá para mandar o código de 6 dígitos, e entrar só com o telefone deixaria qualquer pessoa ver os horários de outra. Até lá, "Meus horários" mostra os agendamentos feitos naquele aparelho (guardados no navegador), e cada agendamento tem o link secreto `/<slug>/meu-horario/<token>` (128 bits) para ver, cancelar e remarcar. Nome e WhatsApp são obrigatórios ao agendar (pedido do João). Quando o WhatsApp entrar, o mesmo link vai na confirmação e o login por código é somado.

## D-28 Arrastar e soltar na agenda só no computador

O arrastar e soltar usa o arrasto nativo do navegador, que funciona com mouse. No celular, o mesmo resultado vem do botão "Remarcar" no detalhe do horário, que só mostra horários livres. Evita uma biblioteca de arrasto por toque.

## D-29 Primeiros passos no lugar do assistente de cadastro

Como os empreendimentos são criados pelo /admin (D-23) já com serviços, valores e fotos, o assistente de 5 passos virou um cartão "Primeiros passos" no Início do painel, com o que falta (serviços, jornada, logo e WhatsApp, divulgar) e a tela de Configurações com QR code e texto pronto para a bio.

## D-30 Botão "Loja" junto com produtos

A vitrine depende do cadastro de produtos e estoque (Fase 3, item 3.7); o botão aparece na página pública quando houver produtos ativos.

## D-31 Profissional com login vê só a própria agenda

Dono e gerente veem tudo. Quem entra como profissional vê Início e a Agenda só com a própria coluna; as telas de gestão redirecionam para a agenda.

## D-32 Tokens OAuth fora do RLS

A tabela `oauth_grants` não tem RLS: o token chega antes de se saber o negócio (é ele que diz qual é). Os tokens são guardados só como hash SHA-256, e cada um fica preso a um negócio. Toda ferramenta do assistente roda depois dentro de `withTenant` daquele negócio, com RLS normal.

## D-33 MCP sem streaming e sem biblioteca

O `/mcp` responde JSON simples (o transporte "streamable HTTP" permite) e implementa só initialize, ping, tools/list e tools/call. Evita uma dependência nova e sessões em memória, o que funciona com vários servidores atrás do Caddy.

## D-34 Escrita do assistente em dois passos

Sem `confirmar=true` as ferramentas que mudam a agenda só devolvem a prévia. O assistente recebe a instrução de mostrar a prévia ao dono e só confirmar depois do "sim". Tudo fica em `ai_commands` e no histórico com origem "muse".

## D-35 Regras do fechamento de comissão

A comissão é calculada item a item sobre o valor do item com o desconto rateado proporcionalmente (a última linha fica com a sobra do arredondamento). Serviço usa a comissão do serviço, senão a do profissional; produto usa a comissão congelada no momento em que entrou na comanda. A gorjeta vai inteira para o profissional. Só contam atendimentos concluídos, pela data do atendimento. O teste `finance.test.ts` traz a planilha de referência.

## D-36 Cobranças agrupadas por cliente, uma por dia

Se o cliente tem várias dívidas, sai uma única mensagem com o total, escolhendo o tipo mais urgente (atrasado > vence hoje > vence amanhã > sem data). Cobrança não depende do aceite de mensagens de relacionamento (é sobre um serviço prestado), mas respeita SAIR e a opção "não mandar cobranças" na ficha do cliente. Sem WhatsApp conectado, "Cobrar agora" abre o WhatsApp do dono com o texto pronto.

## D-37 Loja com reserva pelo WhatsApp

Nenhum dinheiro passa pelo sistema, então a Loja é uma vitrine: o botão "Quero este" abre o WhatsApp do negócio com o produto e o preço. A venda entra na comanda quando o cliente retira, e o estoque baixa nessa hora.

## D-38 Mensalidade em tabelas da plataforma, sem RLS

`subscriptions` e `invoices` são dados da plataforma (o /admin soma todos os negócios para o MRR), como `tenants`. O empreendedor só vê as faturas do negócio dele porque a tela filtra pelo negócio da sessão, conferido no vínculo. Ciclo: fatura 5 dias antes do fim do período, "inadimplente" no dia seguinte ao vencimento, bloqueio depois de 7 dias de carência, reativação na hora da baixa. A tela Mensalidade fica fora do painel para abrir mesmo com a conta bloqueada.

## D-39 Anti-robô simples

Além dos limites por IP e telefone, o agendamento tem um campo invisível ("site"): robôs que preenchem todos os campos são recusados. Sem CAPTCHA para não atrapalhar o cliente no celular; se aparecer abuso de verdade, entra o Cloudflare Turnstile.

## D-40 Modo suporte

O dono da plataforma entra no painel de um negócio pelo /admin. A sessão guarda o negócio do suporte, aparece uma faixa amarela o tempo todo, e o início e o fim ficam no histórico do negócio com o id dele (as ações feitas também).

## D-41 Fase 5 do jeito mais simples

- **Fidelidade**: cartão de carimbos contado pelos atendimentos concluídos (nada para o dono marcar); o prêmio é entregue na ficha do cliente.
- **Pacotes e mensal do cliente**: o dono registra o pacote na ficha e dá baixa sessão a sessão. O pagamento do pacote, como tudo, é por fora.
- **Avaliações**: o link vai no agradecimento pós-atendimento (variável `{avaliar}`), uma por atendimento; o dono pode ocultar uma avaliação da página.
- **Cupom × promoção**: vale o maior desconto, nunca os dois somados. O uso do cupom é contado na mesma transação da reserva.
- **Encaixe**: só no painel, com profissional escolhido; ignora jornada e regras, mas a restrição do banco continua impedindo dois clientes no mesmo horário.
- **Envio em massa**: no máximo 300 por vez, só para quem aceitou e não saiu; a fila de sempre aplica silêncio noturno e limite por hora.

## D-42 Página pública mais fiel às referências (pedido do João)

- **Cadastro primeiro**: a primeira tela do link do negócio pede nome e WhatsApp (com consentimento). O cliente é criado na hora (`POST /api/v1/public/{slug}/cadastro`) e o cadastro fica lembrado no aparelho, por negócio. Na confirmação aparece "Agendando como …" com opção de trocar.
- **Topo da página**: foto grande do negócio, selo "Agenda aberta", nome, descrição, horário mais comum ("08:00–12:00 e 13:00–18:00"), dias de atendimento ("Segunda a Sábado"), endereço e Instagram.
- **Saíram da página pública**: avaliações, galeria de trabalhos e a lista de preços repetida. Os dados continuam no painel; só não aparecem para o cliente.
- **Ordem do agendamento**: serviço → dia → horário → confirmação. O calendário já mostra só os dias em que aquele serviço tem horário.
- **Horário por serviço**: cada serviço pode seguir a jornada do negócio ou ter dias e faixas próprios (uma faixa por dia). O horário final é a jornada do profissional ∩ as faixas do serviço; com vários serviços, vale a interseção de todos.
- **Agenda do dono**: além da grade, o dia escolhido (pelo seletor de data ou pelo mês) mostra a lista de atendimentos com hora, cliente, serviços e valor.

## D-43 Clientes, profissionais e cupons (segunda rodada de ajustes do João)

- **Cliente = WhatsApp**: um cliente por número no negócio (índice único). Se a pessoa digitar o nome de outro jeito, o cadastro continua com o primeiro nome; todas as contas (vezes, gasto, cancelamentos) somam no mesmo cliente.
- **Estatísticas**: três listas com nome e WhatsApp (link direto): há mais de 30 dias sem atendimento, quem mais marcou e quem mais cancelou.
- **Profissionais na criação do negócio**: o admin cadastra quantos quiser, cada um com dias, horário e almoço. O dono pode só administrar (fica fora da agenda do cliente). Depois, tudo se ajusta em Equipe.
- **Desmarcar**: o padrão agora é 1 dia de antecedência (negócios que estavam no padrão antigo de 2h passaram para 1 dia). Depois disso, o link do cliente só mostra o aviso para falar com o estabelecimento; o painel continua podendo cancelar.
- **Mais de um serviço**: já existia e continua ligado por padrão.
- **Saíram**: promoção por horário e cartão fidelidade (telas, regras e desconto). As tabelas ficam no banco, sem uso, para não apagar histórico. A mensagem pós-atendimento deixou de pedir avaliação.
- **Crescimento**: tabela de clientes com vezes que marcou e valor gasto, envio em massa e, por último, os cupons (código e porcentagem).

## D-44 Escolha do profissional pela foto

- **Logo depois do cadastro** (nome e WhatsApp), quando o negócio tem mais de um profissional, o primeiro passo é escolher pela foto. Tocar na foto mostra os dias e horários daquela pessoa; "Continuar com…" segue para serviço → dia → horário.
- **Tanto faz**: um link discreto deixa o cliente seguir sem escolher (o sistema pega o primeiro profissional livre, como antes).
- **Serviços filtrados**: depois de escolher, só aparecem os serviços que aquele profissional faz.
- **Saiu** a fileira de botões de profissional embaixo dos serviços.
- **Um profissional só**: o passo é pulado.
- **Foto**: enviada na criação do negócio (em cada profissional) e em Equipe. Sem foto, aparecem as iniciais.

## D-45 WhatsApp oficial (Cloud API da Meta)

- **Um número da plataforma para todos os negócios** (`WHATSAPP_PROVIDER=cloud`). Cada negócio com o próprio número exigiria ser parceiro tecnológico da Meta (Embedded Signup e revisão do app); fica para depois e a interface do provedor já comporta.
- **Modelos aprovados**: fora da janela de 24h a Meta só aceita modelos. Há um por tipo de mensagem em `src/server/whatsapp/templates.ts` (22 no total, variáveis nomeadas). A fila guarda as variáveis (`messages.vars`) e, no oficial, o histórico mostra o texto do modelo. Os textos personalizados do painel continuam valendo para o Evolution.
- **Respostas** (1, 2, SAIR) chegam num webhook único (`/api/v1/webhooks/meta`, assinatura `X-Hub-Signature-256`). O negócio é o que mandou a última mensagem para aquele telefone; sem mensagem, onde ele é cliente. Percorre os negócios um a um dentro do RLS (simples; se passar de algumas centenas de negócios, trocar por uma tabela de rotas).
- **Celular do Brasil sem o nono dígito** no webhook é corrigido antes de procurar o cliente.
- `pnpm whatsapp:modelos` cadastra os modelos na Meta e mostra a situação de cada um.
- O `docker-compose.yml` passou a repassar ao app as variáveis de WhatsApp, Pix da plataforma e webhook de erros (antes ficavam de fora).

## D-46 Nome Mozzagenda e dados da empresa

- O produto passou a se chamar **Mozzagenda** (domínio `mozzagenda.com.br`). Nomes internos que o usuário não vê (papéis do banco `agendinha_*`, pasta, projeto do Docker, chaves do navegador) ficaram como estavam, para não quebrar instalações e dados.
- **Dados da empresa** em `src/lib/company.ts` (Mozzatech Ltda., CNPJ, WhatsApp, e-mail, Instagram): rodapé da página inicial, termos e privacidade. Sem `CONTACT_WHATSAPP` no `.env`, os botões de contato usam o WhatsApp da Mozzatech.
- **Logo da Mozzatech** igual ao do site, discreta: no rodapé da página inicial e das páginas legais, e um "Mozzagenda · por Mozzatech" pequeno no fim da página do negócio, do login e do painel.
- Página inicial atualizada: escolha do profissional pela foto e WhatsApp oficial. Saiu a promessa "sem taxa por mensagem", que deixou de valer com a API da Meta.

## D-47 Aparência escolhida pelo empreendedor

- Em **Configurações**, o primeiro cartão é "Aparência da sua página": 12 cores prontas mais "Outra cor", 5 estilos de letra, foto (ou logo) e foto de capa, com prévia ao vivo antes de salvar.
- As letras vêm do `@fontsource-variable` (instaladas no projeto, sem buscar fonte de fora) e mudam só os **títulos**, pela variável CSS `--font-brand`. O texto corrido continua na fonte padrão, para manter a leitura fácil no celular.
- A capa aparece no topo da página do negócio com a foto por cima. Sem capa, a página fica como antes.
- A cor e a fonte valem só para a página do negócio. O painel do empreendedor segue o visual da Mozzagenda.

## D-48 Senha inicial e painel no celular

- **Troca obrigatória da senha inicial:** quem recebe a senha de outra pessoa (dono criado pelo /admin, profissional criado pelo dono) entra e cai em "Crie a sua senha" antes de usar o painel (`users.must_change_password`). Trocar a senha encerra as outras sessões abertas. Qualquer pessoa pode trocar depois em "Trocar senha".
- **Painel no celular:** barra fixa embaixo com Início, Agenda, Clientes, Financeiro e "Mais" (lista completa, minha página, trocar senha e sair). As abas do topo ficam só em telas largas. O cabeçalho no celular mostra só o nome do negócio e o botão de tema.
- Testes de mensagens que dependiam da hora do dia (silêncio das 21h às 8h) agora passam em qualquer horário.

## D-49 Preço, exclusão, conveniência e visual Mozzatech

- **Mensalidade R$ 69,90** (`PLATFORM_PRICE_CENTS=6990`). A migração 0016 atualiza assinaturas e faturas em aberto que estavam em R$ 59,90.
- **Exclusão do negócio em 60 dias** (antes 90), nos termos, no painel e no ciclo diário.
- **Produtos como "Conveniência":** bolinha flutuante no canto inferior direito da página do negócio (com a foto do primeiro produto ou um ícone), que abre a lista para reservar pelo WhatsApp. Produto ganhou foto. No menu, Produtos fica logo depois de Serviços. Salvar um produto atualiza a página pública na hora (antes só a /loja).
- **Visual no estilo do site da Mozzatech:** rótulos em fonte mono ("// COMO FUNCIONA"), títulos com espaçamento apertado, grade fina com brilho azul no topo, faixa de palavras grandes em movimento (parada para quem pediu menos animação), passos em linha do tempo, recursos em grade com bordas finas e botão flutuante do WhatsApp na página inicial.

## D-50 Equipe e automações com a Mozzatech

- **Incluir ou excluir profissional** é só com a Mozzatech: o empreendedor vê um cartão "Pedir pelo WhatsApp". O admin faz pelo **modo suporte** (/admin → "Entrar como suporte"). O empreendedor continua editando horários, foto e serviços de quem já está cadastrado e pode dar login a um profissional.
- **Automações** (textos e horários das mensagens) ficam só leitura para o empreendedor, porque a Mozzatech paga os disparos. O admin muda por negócio, também pelo modo suporte. As ações do servidor recusam fora do modo suporte.
- Visual mais limpo: a faixa de palavras ficou numa linha só, menor e discreta, e o brilho azul ficou mais suave.

## D-51 Temas, fundos e mais fontes

- **Temas prontos** (Mozza, Noite, Rosé, Natural, Terracota, Barbearia): um toque aplica cor, letra e fundo; depois o empreendedor ajusta cada parte.
- **Fundo da página:** liso, grade Mozza (com brilho na cor do negócio), pontinhos, degradê ou foto própria (com véu claro/escuro para o texto continuar legível). Colunas `tenants.background` e `tenants.background_url`.
- **Fontes novas:** Clássica (Lora), Arredondada (Quicksand) e Impacto (Bebas Neue), todas do @fontsource, sem serviço externo.
- **Painel:** rótulo "// NOME DA TELA" no topo de cada tela, grade sutil no cabeçalho e aba ativa em pílula clara/escura, como os botões do site da Mozzatech.

## Pendências conhecidas (para revisar nas próximas fases)

- **E-mail transacional** (recuperar senha, alertas) ainda não existe: entra junto com as notificações (Fase 2).
- **2FA opcional** (SDD §10): não entrou. Com login por e-mail e senha forte e limite de tentativas, fica para depois do lançamento.
- **Gateway de cobrança** (Asaas/Mercado Pago): a interface `BillingProvider` está pronta; falta criar a conta e as credenciais.

## D-52 · Backup no Google Drive, app no celular e prévia do link

- **Backup:** `deploy/ativar-backup.sh` agenda o `backup.sh` (3h) e o teste de restauração (domingo 4h). As fotos ficam no banco, então o dump já leva tudo. A cópia externa usa o rclone com o Google Drive do dono (`deploy/conectar-google-drive.sh`), 30 dias guardados. O `.env` (senhas) fica só na VPS, de propósito.
- **App no celular:** cada negócio tem dois manifestos, o da página do cliente (`/<slug>/manifest.webmanifest`) e o do painel (`/<slug>/painel.webmanifest`, início em `/app`). O do painel fica sob o slug porque o celular baixa o manifesto sem o cookie de login. O ícone (`/<slug>/icone/<tamanho>`) é a foto do negócio em PNG ou, sem foto, a inicial sobre a cor da marca, desenhada com a fonte embutida do Next (a imagem Docker não tem fontes). No iPhone não existe botão de instalar: o cartão ensina o caminho pelo Compartilhar.
- **Prévia do link:** `/<slug>/previa.jpg` (1200×630, JPEG leve para o WhatsApp mostrar grande), com capa, foto e nome.
- **Alertas:** `ERROR_WEBHOOK_URL` aceita ntfy.sh (notificação no celular, sem conta) além de Discord/Slack; o mesmo aviso repete no máximo a cada 10 minutos. Site fora do ar fica com um monitor externo (UptimeRobot), porque um aviso de dentro da VPS não dispara se ela cair.
- **Lista de espera:** já existia na página do cliente e no envio; agora aparece no painel, na agenda do dia.

## D-53 · Só 3 automações ligadas por padrão

Quem paga os envios do WhatsApp oficial é a Mozzatech, então negócio novo vem só com **lembrete 24h antes**, **lembrete 2h antes** e **sumidos** (30 dias sem vir). As outras (confirmação, avisos ao dono, cobranças, pós-atendimento, aniversário, lista de espera etc.) o admin liga por negócio, pelo modo suporte. A migração 0018 aplicou o mesmo padrão ao que já estava gravado. "Sumidos" é mensagem de marketing: só vai para quem aceitou receber mensagens.

## D-54 · Só 3 automações no sistema; cobrança e aviso de agendamento pelo WhatsApp de cada um

- Existem só o **lembrete 24h**, o **lembrete 2h** e o **"sumidos" (30 dias)** (`src/server/automation-kinds.ts`). O painel mostra só essas, só elas podem ser editadas, e só os modelos delas vão para a Meta (com nomes novos: `agd_lembrete_24h`, `agd_lembrete_2h`, `agd_volta_30d`, textos que citam o nome do negócio). `pnpm whatsapp:modelos --limpar` apaga na Meta os outros modelos `agd_*`. O código das outras automações continua, desligado, para voltar no futuro.
- **Cobrança:** o botão "Cobrar no WhatsApp" do Financeiro abre o WhatsApp do próprio empreendedor com o valor em aberto e a chave Pix dele (sem fila, sem custo para a Mozzatech).
- **Novo agendamento:** quem avisa o empreendedor é o cliente, pelo WhatsApp dele (botão na tela de "Horário marcado!", D-52+). Não há aviso automático ao dono.

## D-55 · Lembrete de 24h: "não" cancela e o silêncio confirma

O horário marcado já nasce confirmado; o lembrete de 24h avisa que, sem resposta em 10 minutos, ele continua confirmado (não precisa de nenhum job: o silêncio não muda nada). Respostas que cancelam: 2, cancelar, cancela, cancelo, ou qualquer frase que comece com "não". O modelo na Meta ganhou nome novo (`agd_lembrete_24h_v2`) porque o texto mudou.

## D-56 · Dois planos: Essencial e Profissional

- **Essencial (R$ 39,90/mês):** página de agendamento com a cara do negócio, clientes, financeiro, "Cobrar no WhatsApp" pelo celular do próprio empreendedor e aviso de novo horário pelo WhatsApp do cliente. **Sem mensagem automática** (nenhuma sai da fila; só a resposta a quem escreveu) e 1 profissional.
- **Profissional (R$ 69,90/mês):** tudo do Essencial, lembretes 24h/2h, "sumidos" (30 dias), até 3 profissionais, estatísticas e o assistente (Claude/ChatGPT). Inclui 400 mensagens automáticas por mês; acima disso as mensagens continuam saindo e o excedente é cobrado à parte (o painel mostra o uso em Automações).
- **Anual:** 10 mensalidades por 12 meses (2 meses grátis), combinado pelo WhatsApp e lançado à mão; não há cobrança anual automática.
- O plano fica em `tenants.plan` (padrão `profissional`, para não tirar nada de quem já usa). O /admin escolhe o plano ao cadastrar e troca na página do negócio; a troca muda o valor das próximas faturas (a fatura já aberta fica como está). Preços em `PLAN_ESSENCIAL_CENTS` e `PLAN_PROFISSIONAL_CENTS` (o antigo `PLATFORM_PRICE_CENTS` ainda vale para o Profissional se o novo não existir).
- Recurso fora do plano não some: aparece um cartão "Disponível no plano Profissional" com o botão para pedir a troca.
