import type { Metadata } from "next";
import Link from "next/link";
import { Dado, LegalPage } from "@/components/legal/LegalPage";
import { EMPRESA } from "@/config/empresa";
import { t } from "@/i18n";

// Dinâmica para o canonical usar o APP_URL de produção (lido na requisição, não no build).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("legal.termsTitle"),
  description: t("legal.termsDescription"),
  alternates: { canonical: "/termos" },
};

const marca = EMPRESA.nomeFantasia;

/** Termos de Uso, com as cláusulas de tratamento de dados (operador). Rascunho: precisa de revisão jurídica. */
export default function TermsPage() {
  return (
    <LegalPage title={t("legal.termsTitle")}>
      <h2>1. Sobre estes termos</h2>
      <p>
        Estes Termos de Uso regem o uso do {marca}, plataforma oferecida por <Dado>{EMPRESA.razaoSocial}</Dado>, CNPJ{" "}
        <Dado>{EMPRESA.cnpj}</Dado>, com sede em <Dado>{EMPRESA.endereco}</Dado>. Ao criar uma conta, você declara que leu e
        aceita estes termos e a <Link href="/privacidade">Política de Privacidade</Link>.
      </p>

      <h2>2. O serviço</h2>
      <p>
        O {marca} oferece, por assinatura, uma página pública de agendamento para o seu negócio e um painel para organizar
        agenda, clientes, serviços e equipe. Alguns recursos descritos na página de venda podem ser liberados aos poucos.
      </p>
      <p>
        <strong>A plataforma não recebe pagamentos dos seus clientes.</strong> O dinheiro dos atendimentos é combinado e pago
        diretamente entre você e seus clientes; o sistema serve só para registrar e organizar.
      </p>

      <h2>3. Conta</h2>
      <ul>
        <li>Você precisa ter pelo menos 18 anos e informar dados verdadeiros.</li>
        <li>Você é responsável pela sua senha e por tudo o que for feito com a sua conta, inclusive por pessoas da sua equipe a quem der acesso.</li>
        <li>Avise-nos em <Dado>{EMPRESA.emailContato}</Dado> se suspeitar de uso indevido da sua conta.</li>
      </ul>

      <h2>4. Teste grátis, mensalidade e cancelamento</h2>
      <ul>
        <li>Novas contas têm um período de teste grátis, sem cartão, informado na página de venda.</li>
        <li>Depois do teste, o uso depende do pagamento da mensalidade do plano único, no valor informado na página de venda.</li>
        <li>Sem pagamento, a conta pode ser suspensa: a página pública e o painel ficam indisponíveis até a regularização.</li>
        <li>Você pode cancelar quando quiser. Após o encerramento, os dados são excluídos ou anonimizados em até 90 dias, como descrito na Política de Privacidade.</li>
      </ul>

      <h2>5. Endereço da página e conteúdo</h2>
      <ul>
        <li>
          O endereço da sua página (ex.: <code>/barbeariajoao</code>) não pode ser ofensivo nem usar nome ou marca de terceiros sem
          autorização. Podemos recusar, trocar ou suspender endereços que violem esta regra.
        </li>
        <li>
          Você continua dono dos textos, fotos e logos que publicar, e nos autoriza a exibi-los na sua página e no painel enquanto
          usar o serviço. Você garante que tem o direito de usar esse conteúdo.
        </li>
      </ul>

      <h2>6. Uso proibido</h2>
      <p>Não é permitido usar a plataforma para:</p>
      <ul>
        <li>enviar mensagens em massa ou não solicitadas (spam), ou falar com pessoas que não são seus clientes;</li>
        <li>atividades ilegais, fraude ou divulgação de conteúdo ofensivo ou discriminatório;</li>
        <li>tentar acessar dados de outros negócios, burlar limites de segurança ou sobrecarregar o sistema.</li>
      </ul>

      <h2>7. Dados dos seus clientes (LGPD)</h2>
      <p>
        Sobre os dados dos clientes do seu negócio, <strong>você é o controlador</strong> e o {marca} é o{" "}
        <strong>operador</strong> (arts. 5º, VI e VII, e 39 da LGPD). Esta cláusula funciona como o contrato de tratamento de
        dados entre nós:
      </p>
      <ul>
        <li>Você é responsável por ter base legal para tratar os dados dos seus clientes e por atender aos pedidos deles.</li>
        <li>Nós tratamos esses dados só para prestar o serviço a você, conforme suas instruções dadas pelo painel, e nunca para fins próprios.</li>
        <li>Quem acessa esses dados do nosso lado tem dever de sigilo.</li>
        <li>Mantemos as medidas de segurança descritas na Política de Privacidade, inclusive a separação dos dados de cada negócio.</li>
        <li>Damos ferramentas para você exportar e anonimizar os dados de um cliente, e ajudamos a responder pedidos de titulares.</li>
        <li>Avisamos você sem demora se houver um incidente de segurança com dados dos seus clientes.</li>
        <li>Ao fim do contrato, excluímos ou anonimizamos esses dados em até 90 dias, salvo obrigação legal de guardar.</li>
        <li>Só usamos suboperadores (como hospedagem) com as mesmas obrigações de proteção, listados na Política de Privacidade.</li>
      </ul>

      <h2>8. Mensagens pelo WhatsApp</h2>
      <p>
        Quando o envio de mensagens pelo seu próprio WhatsApp estiver disponível, ele usará uma conexão por QR code que{" "}
        <strong>não é oficial do WhatsApp</strong>. Isso traz o risco de o WhatsApp bloquear o seu número, principalmente se
        houver envio em massa ou muitas denúncias. Para reduzir o risco, o sistema só envia mensagens a quem agendou com você,
        com limites diários e opção de o cliente parar de receber. Ao ligar o recurso, você declara ciência desse risco.
      </p>

      <h2>9. Disponibilidade e responsabilidade</h2>
      <ul>
        <li>Trabalhamos para manter o serviço no ar e com cópias de segurança, mas podem ocorrer interrupções para manutenção ou por falhas de terceiros.</li>
        <li>
          Não respondemos por prejuízos causados por uso indevido da conta, por informações erradas cadastradas pelo negócio,
          nem por combinações e pagamentos feitos entre o negócio e seus clientes.
        </li>
        <li>Nada nestes termos limita direitos que a lei garante ao consumidor.</li>
      </ul>

      <h2>10. Suspensão e encerramento</h2>
      <p>
        Podemos suspender ou encerrar contas que violem estes termos ou a lei, avisando o motivo sempre que possível.
      </p>

      <h2>11. Mudanças nos termos</h2>
      <p>
        Podemos atualizar estes termos. Mudanças relevantes serão avisadas antes de valer; se você não concordar, pode cancelar
        a conta.
      </p>

      <h2>12. Lei e foro</h2>
      <p>
        Estes termos seguem as leis do Brasil. Fica eleito o foro da comarca de <Dado>{EMPRESA.foro}</Dado>, ressalvado o direito
        do consumidor de propor ação no foro do seu domicílio.
      </p>

      <h2>13. Contato</h2>
      <p>
        Dúvidas sobre estes termos: <Dado>{EMPRESA.emailContato}</Dado>. Sobre dados pessoais:{" "}
        <Link href="/privacidade#titular">fale com o encarregado</Link>.
      </p>
    </LegalPage>
  );
}
