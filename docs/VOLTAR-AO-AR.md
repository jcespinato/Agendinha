# Desligar a VPS e voltar ao ar depois

O código fica no GitHub. O que só existe na VPS são os **dados** (negócios, clientes, agendamentos, fotos)
e o **`.env`** (senhas do banco e credenciais do WhatsApp). Sem esses dois arquivos, o que foi cadastrado se perde.

## Antes de cancelar a VPS

1. Na VPS, faça o backup e teste se ele restaura:

   ```bash
   cd /root/agendinha && bash deploy/backup.sh && bash deploy/testar-restauracao.sh
   ```

   Precisa terminar com `✓ Backup ... restaurado: X negócios, Y agendamentos`.

2. No seu computador (PowerShell, fora da VPS), baixe a pasta:

   ```powershell
   scp -P 22022 -r root@IP-DA-VPS:/var/backups/agendinha "$HOME\Downloads\mozzagenda-backup"
   ```

3. Confira que a pasta tem um `agendinha-AAAA-MM-DD.dump` (os dados) e um `env-AAAA-MM-DD.txt` (as senhas), os
   dois com tamanho maior que zero. Guarde uma segunda cópia em outro lugar. O arquivo `env` tem senhas: não
   mande para ninguém.

Só cancele a VPS depois dos três passos.

## O que manter enquanto estiver fora do ar

- **Domínio** (`mozzagenda.com.br`): não deixe vencer, senão outra pessoa pode registrar.
- **Chip do WhatsApp oficial**: mantenha a linha ativa, com recarga se for pré-pago. Não instale o
  WhatsApp comum nesse número.
- **App e modelos na Meta**: não apague. O token salvo no `env` continua sendo usado na volta.
- **Repositório no GitHub**: não apague.

Com a VPS desligada, o site, o painel, os lembretes e os links dos clientes param de funcionar.

## Voltar ao ar

1. Contrate uma VPS com **Ubuntu 24.04, sem cPanel/Plesk**, 2 GB de memória ou mais.
2. No painel do domínio, aponte o registro **A** para o IP novo.
3. No seu computador, mande a pasta do backup para a VPS nova (a porta do SSH pode ser 22 ou 22022):

   ```powershell
   scp -P 22022 -r "$HOME\Downloads\mozzagenda-backup" root@IP-NOVO:/root/mozzagenda-backup
   ```

4. Na VPS nova:

   ```bash
   git clone https://github.com/jcespinato/agendinha.git agendinha && cd agendinha
   sudo bash deploy/voltar-ao-ar.sh /root/mozzagenda-backup
   ```

   O repositório é privado: no lugar da senha, o clone pede um token do GitHub. O script instala o Docker,
   recupera o `.env`, restaura os dados e sobe o site com HTTPS. Se o banco já tiver negócios, ele para sem
   mexer em nada.

5. Ligue o backup automático de novo: `bash deploy/ativar-backup.sh`.

## Conferir na volta

- [ ] `https://mozzagenda.com.br/admin` abre com o seu login antigo.
- [ ] A página de um negócio abre e mostra as fotos.
- [ ] Em `/admin`, renove as mensalidades vencidas: negócio com mensalidade vencida pode aparecer bloqueado.
- [ ] No app da Meta, em Webhook, clique em **Verificar e salvar** de novo e confira o campo `messages`.
- [ ] Marque um horário de teste para dali a 2h15 e veja se o lembrete chega. Se o token tiver sido
      revogado, gere outro e rode `bash deploy/configurar-whatsapp.sh`.
