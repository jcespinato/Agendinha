import type { Metadata } from "next";
import Link from "next/link";
import { Dado, LegalPage } from "@/components/legal/LegalPage";
import { EMPRESA, PREENCHER } from "@/config/empresa";
import { t } from "@/i18n";

// Dinâmica para o canonical usar o APP_URL de produção (lido na requisição, não no build).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("legal.privacyTitle"),
  description: t("legal.privacyDescription"),
  alternates: { canonical: "/privacidade" },
};

const marca = EMPRESA.nomeFantasia;

/**
 * Política de Privacidade (LGPD, Lei 13.709/2018). Rascunho: precisa de revisão jurídica.
 * Descreve o que o sistema faz HOJE; ao ligar WhatsApp, e-mail ou cobrança, atualize o texto
 * e a versão em src/config/empresa.ts.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title={t("legal.privacyTitle")}>
      <h2>1. Quem somos</h2>
      <p>
        O {marca} é uma plataforma on-line de agendamento para barbeiros, manicures e outros prestadores de serviço. Cada negócio
        ganha uma página pública de agendamento e um painel de gestão.
      </p>
      <ul>
        <li>
          Razão social: <Dado>{EMPRESA.razaoSocial}</Dado>
        </li>
        <li>
          CNPJ: <Dado>{EMPRESA.cnpj}</Dado>
        </li>
        <li>
          Endereço: <Dado>{EMPRESA.endereco}</Dado>
        </li>
        <li>
          Contato: <Dado>{EMPRESA.emailContato}</Dado> · <Dado>{EMPRESA.telefone}</Dado>
        </li>
        <li>
          Encarregado de dados (DPO): <Dado>{EMPRESA.encarregado.nome}</Dado>, <Dado>{EMPRESA.encarregado.email}</Dado>
        </li>
      </ul>

      <h2>2. Nosso papel em cada tipo de dado</h2>
      <p>A plataforma atende duas pessoas diferentes, e o nosso papel muda conforme o caso:</p>
      <ul>
        <li>
          <strong>Empreendedores que criam uma agenda</strong> (e quem visita este site): somos <strong>controladores</strong> dos
          dados da conta. Decidimos como esses dados são usados, sempre conforme esta política.
        </li>
        <li>
          <strong>Clientes dos negócios</strong> (quem agenda um horário): o <strong>negócio</strong> é o controlador dos dados dos
          seus clientes, e o {marca} é <strong>operador</strong>: guardamos e processamos esses dados só para prestar o serviço ao
          negócio e conforme as instruções dele (art. 39 da LGPD). Para pedidos sobre esses dados, fale primeiro com o negócio
          onde você agendou; se nos escrever, encaminhamos o pedido a ele.
        </li>
      </ul>

      <h2>3. Dados que coletamos e para quê</h2>
      <h3>3.1 Conta do empreendedor</h3>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Dado</th>
              <th>Para quê</th>
              <th>Base legal (art. 7º)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Nome, e-mail, WhatsApp, nome do negócio e endereço da página</td>
              <td>Criar e manter sua conta e sua página, falar com você sobre o serviço</td>
              <td>Execução de contrato (V)</td>
            </tr>
            <tr>
              <td>Senha</td>
              <td>Proteger o acesso. Guardamos só um código irreversível (hash Argon2id), nunca a senha</td>
              <td>Execução de contrato (V)</td>
            </tr>
            <tr>
              <td>Dados da página do negócio (endereço, horários, serviços, preços, fotos, logo)</td>
              <td>Mostrar a página pública que você configurou</td>
              <td>Execução de contrato (V)</td>
            </tr>
            <tr>
              <td>Endereço IP, navegador, data e hora de acesso</td>
              <td>Manter você conectado, limitar tentativas de login e prevenir fraude</td>
              <td>Legítimo interesse (IX) e obrigação legal (II)</td>
            </tr>
            <tr>
              <td>Registro das ações feitas no painel (log de auditoria)</td>
              <td>Segurança, suporte e prova do que foi alterado</td>
              <td>Legítimo interesse (IX)</td>
            </tr>
            <tr>
              <td>Data e versão do aceite destes documentos</td>
              <td>Provar o aceite dos Termos de Uso e desta política</td>
              <td>Execução de contrato (V) e exercício regular de direitos (VI)</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>3.2 Clientes dos negócios</h3>
      <p>
        Por conta do negócio, guardamos: nome, WhatsApp, e-mail (se informado), data de nascimento (se informada), observações
        do negócio sobre o atendimento, histórico de agendamentos e se o cliente aceitou receber mensagens. A base legal é
        definida pelo negócio, que é o controlador; normalmente é a execução do serviço contratado e, para mensagens que não
        sejam sobre o próprio agendamento, o consentimento.
      </p>

      <h2>4. Com quem compartilhamos</h2>
      <p>Não vendemos nem alugamos dados pessoais. Compartilhamos só o necessário com:</p>
      <ul>
        <li>
          <strong>Hospedagem</strong>: <Dado>{PREENCHER + ": nome do provedor de servidor/banco de dados"}</Dado>, que guarda os
          dados como nosso operador.
        </li>
        <li>
          <strong>O negócio onde você agendou</strong>: vê os seus dados de cliente no painel dele.
        </li>
        <li>
          <strong>Autoridades</strong>: quando a lei ou uma ordem judicial exigir.
        </li>
      </ul>
      <p>
        O site não usa ferramentas de publicidade nem de estatística de terceiros (como Google Analytics ou Meta Pixel), e as
        fontes são servidas pelo nosso próprio servidor. O botão &ldquo;Fale no WhatsApp&rdquo; leva ao WhatsApp, que tem
        política de privacidade própria. Se passarmos a usar outros operadores (por exemplo, envio de e-mails, mensagens de
        WhatsApp ou cobrança da mensalidade), atualizaremos esta política antes.
      </p>

      <h2>5. Transferência internacional</h2>
      <p>
        Os dados ficam em servidores localizados em <Dado>{PREENCHER + ": país/região do servidor"}</Dado>. Se algum dado for
        transferido para fora do Brasil, isso será feito só nos casos permitidos pelo art. 33 da LGPD (por exemplo, com cláusulas
        contratuais de proteção de dados).
      </p>

      <h2>6. Cookies</h2>
      <p>
        Usamos um único cookie, estritamente necessário, para manter o login no painel. Não usamos cookies de estatística nem de
        publicidade. Detalhes na <Link href="/cookies">Política de Cookies</Link>.
      </p>

      <h2>7. Por quanto tempo guardamos</h2>
      <ul>
        <li>Sessão de login: até 30 dias, ou até você sair da conta.</li>
        <li>Registro de tentativas de login (IP e e-mail digitado): 24 horas.</li>
        <li>Dados da conta, da página e log de auditoria: enquanto a conta estiver ativa.</li>
        <li>
          Depois do encerramento da conta: excluídos ou anonimizados em até 90 dias, inclusive os dados dos clientes do negócio,
          salvo o que a lei obrigar a guardar por mais tempo (por exemplo, registros fiscais da cobrança da mensalidade).
        </li>
        <li>
          Dados de clientes de um negócio: pelo tempo que o negócio definir. O negócio pode exportar ou anonimizar os dados de
          um cliente a qualquer momento.
        </li>
      </ul>

      <h2 id="titular">8. Seus direitos e como exercê-los</h2>
      <p>Pelo art. 18 da LGPD, você pode pedir, a qualquer momento e sem custo:</p>
      <ul>
        <li>confirmação de que tratamos seus dados e acesso a eles;</li>
        <li>correção de dados incompletos, errados ou desatualizados;</li>
        <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados fora da lei;</li>
        <li>portabilidade dos dados a outro fornecedor;</li>
        <li>eliminação dos dados tratados com base no seu consentimento, e a revogação desse consentimento;</li>
        <li>informação sobre com quem compartilhamos seus dados e sobre as consequências de não dar consentimento;</li>
        <li>oposição a um tratamento que descumpra a lei.</li>
      </ul>
      <p>
        <strong>Como pedir:</strong> escreva para o nosso encarregado de dados em <Dado>{EMPRESA.encarregado.email}</Dado>,
        informando seu nome e o WhatsApp ou e-mail usado na plataforma. Podemos pedir uma confirmação de identidade para
        proteger você. Respondemos em até 15 dias. Se você é cliente de um negócio, o pedido é atendido junto com o negócio,
        que é o controlador desses dados.
      </p>
      <p>
        Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em{" "}
        <a href="https://www.gov.br/anpd" target="_blank" rel="noopener noreferrer">
          gov.br/anpd
        </a>
        .
      </p>

      <h2>9. Segurança</h2>
      <p>
        Usamos conexão criptografada (HTTPS), senhas guardadas com Argon2id, separação dos dados de cada negócio no próprio banco
        de dados (um negócio não consegue ler dados de outro), limite de tentativas de login, cookie de sessão protegido e acesso
        restrito aos servidores. Nenhum sistema é 100% seguro; se acontecer um incidente que possa trazer risco ou dano
        relevante, avisaremos os afetados e a ANPD, como manda o art. 48 da LGPD.
      </p>

      <h2>10. Crianças e adolescentes</h2>
      <p>
        A conta de empreendedor é só para maiores de 18 anos. Agendamentos para menores de idade devem ser feitos por um dos
        pais ou responsável. Cabe ao negócio, como controlador, tratar esses dados no melhor interesse da criança ou do
        adolescente (art. 14 da LGPD).
      </p>

      <h2>11. Mudanças nesta política</h2>
      <p>
        Podemos atualizar esta política quando o serviço mudar. A data da última atualização fica no topo da página. Mudanças
        relevantes serão avisadas no painel ou por e-mail antes de valer.
      </p>
    </LegalPage>
  );
}
