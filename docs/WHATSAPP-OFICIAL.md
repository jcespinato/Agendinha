# WhatsApp oficial (API da Meta): passo a passo

Com o WhatsApp oficial, **um número da Mozzagenda** manda as mensagens de todos os negócios
(confirmação, lembretes, cancelamento, cobranças, avisos ao dono). O cliente responde nesse mesmo
número: `1` confirma, `2` cancela e `SAIR` para de receber. A resposta vai para o negócio que mandou a
última mensagem para aquele telefone.

O que muda em relação ao WhatsApp comum (Evolution):

- **Não precisa de QR code** nem de celular ligado. Não há risco de bloqueio por "parecer robô".
- **O texto de cada mensagem é um modelo aprovado pela Meta** (`src/server/whatsapp/templates.ts`).
  No painel, o dono liga, desliga e ajusta os horários; o texto não muda por negócio.
- **A Meta cobra por mensagem entregue** (modelos de utilidade custam centavos; os de marketing, um
  pouco mais). Respostas ao cliente dentro de 24h depois que ele escreveu são grátis.
  Tabela: <https://developers.facebook.com/docs/whatsapp/pricing>.

## Antes de começar

- Um número de celular **que não esteja no aplicativo do WhatsApp** (um chip novo, ou apague a conta
  do WhatsApp daquele número antes). Ele precisa receber SMS ou ligação para o código.
- O sistema já no ar com domínio e HTTPS (`deploy/instalar.sh`).

## 1. Conta e app na Meta

1. Entre em <https://business.facebook.com> e crie o **portfólio empresarial** (nome da empresa, seu
   nome e e-mail). Depois, em Configurações → Central de segurança, faça a **verificação da empresa**
   (CNPJ). Dá para começar antes, mas a verificação aumenta o limite de mensagens por dia.
2. Em <https://developers.facebook.com/apps>, **Criar app** → caso de uso **"Conectar-se com clientes
   pelo WhatsApp"** → escolha o portfólio do passo 1.
3. No app, menu **WhatsApp → Configuração da API**: clique em **Adicionar número de telefone**, preencha
   o nome que aparece para o cliente (ex.: "Mozzagenda") e confirme o código.
4. Na mesma tela, anote:
   - **Identificação do número de telefone** → `WHATSAPP_CLOUD_PHONE_ID`
   - **Identificação da conta do WhatsApp Business** → `WHATSAPP_CLOUD_WABA_ID`
5. Cadastre uma **forma de pagamento**: WhatsApp Manager → Configurações da conta → Pagamentos.

## 2. Token permanente

O token de teste da tela da API vence em 24h. Para o sistema, gere um que não vence:

1. <https://business.facebook.com/settings> → **Usuários do sistema** → **Adicionar** (função Administrador).
2. **Atribuir ativos**: o app (controle total) e a conta do WhatsApp (controle total).
3. **Gerar token** → escolha o app → validade **Nunca** → marque `whatsapp_business_messaging` e
   `whatsapp_business_management` → copie → `WHATSAPP_CLOUD_TOKEN`.

Guarde o token só no `.env` da VPS. Não mande por chat nem e-mail.

## 3. Segredo do app e webhook

1. No app: **Configurações do app → Básico → Chave secreta do app** → `WHATSAPP_CLOUD_APP_SECRET`.
   Ainda nessa tela, em **URL da Política de Privacidade**, coloque `https://SEU-DOMINIO/privacidade`.
2. Invente uma senha qualquer para o webhook (ex.: `openssl rand -hex 16` na VPS) →
   `WHATSAPP_CLOUD_VERIFY_TOKEN`.

## 4. Ligar no sistema

Na VPS, dentro da pasta `agendinha`, o jeito mais fácil é `bash deploy/configurar-whatsapp.sh`: ele pergunta cada valor (o token e a chave secreta não aparecem na tela), grava no `.env`, reinicia, cadastra os modelos na Meta e mostra os dados do webhook. Se preferir fazer à mão:

```bash
nano .env
```

Preencha (os valores dos passos acima):

```
WHATSAPP_PROVIDER=cloud
WHATSAPP_CLOUD_TOKEN=...
WHATSAPP_CLOUD_PHONE_ID=...
WHATSAPP_CLOUD_WABA_ID=...
WHATSAPP_CLOUD_APP_SECRET=...
WHATSAPP_CLOUD_VERIFY_TOKEN=...
WHATSAPP_CLOUD_DISPLAY_NUMBER=(11) 99999-8888
```

Salve (Ctrl+O, Enter, Ctrl+X) e rode:

```bash
sudo bash deploy/atualizar.sh
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm migrate pnpm whatsapp:modelos
```

O segundo comando cadastra os 22 modelos de mensagem na Meta. A aprovação costuma sair em minutos;
rode o mesmo comando de novo para ver a situação de cada um.

## 5. Webhook (para receber as respostas)

No app da Meta: **WhatsApp → Configuração → Webhook → Editar**:

- URL de retorno: `https://SEU-DOMINIO/api/v1/webhooks/meta`
- Token de verificação: o mesmo `WHATSAPP_CLOUD_VERIFY_TOKEN`

Clique em **Verificar e salvar** e depois **Gerenciar → assine o campo `messages`**.
Por fim, deixe o app no modo **Ao vivo** (chave no topo da página do app).

## 6. Testar

1. Faça um agendamento na página de um negócio usando o seu próprio WhatsApp.
2. A confirmação chega do número da Mozzagenda. No painel, em **Automações → Histórico**, aparece como enviada.
3. Responda `SAIR` e veja a resposta automática.

Se uma mensagem ficar com erro no histórico, o texto do erro diz o motivo (modelo ainda em análise,
token errado, falta de forma de pagamento). Enquanto isso, o painel mostra o botão para mandar pelo
WhatsApp do próprio celular.
