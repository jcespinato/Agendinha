import { LegalPage } from "@/components/legal/LegalPage";
import { COMPANY } from "@/lib/company";

export const metadata = { title: "Termos de uso" };

export default function TermsPage() {
  return (
    <LegalPage title="Termos de uso">
      <p>Estes termos valem para quem contrata a Mozzagenda (o “empreendedor”) e para quem agenda pelos links dos negócios (o “cliente”). A Mozzagenda é um serviço da {COMPANY.legalName}, CNPJ {COMPANY.cnpj}.</p>
      <h2>O que é o serviço</h2>
      <p>A Mozzagenda é uma agenda online com lembretes e controle de pagamentos. Nenhum dinheiro passa pela Mozzagenda: o cliente paga direto ao negócio (Pix, dinheiro ou cartão) e o sistema só registra.</p>
      <h2>Conta e mensalidade</h2>
      <ul>
        <li>O teste grátis dura 7 dias. Depois, a mensalidade é cobrada todo mês, de forma antecipada.</li>
        <li>Com a mensalidade vencida há mais de 7 dias, a conta é bloqueada até o pagamento. Os dados ficam guardados.</li>
        <li>O empreendedor pode pedir a exclusão do negócio a qualquer momento. Os dados são apagados em até 90 dias.</li>
      </ul>
      <h2>WhatsApp</h2>
      <p>As mensagens automáticas (confirmação, lembretes, avisos e cobranças) saem pelo WhatsApp oficial da Mozzagenda, pela plataforma da Meta, com textos aprovados por ela. O cliente pode responder SAIR a qualquer momento para não receber mais. A Mozzagenda respeita horário de silêncio, mas não garante a entrega, que depende da Meta e do celular do cliente.</p>
      <h2>Responsabilidades</h2>
      <ul>
        <li>O empreendedor é responsável pelos dados que cadastra, pelos preços e pelo atendimento.</li>
        <li>O empreendedor só deve mandar mensagens para clientes que aceitaram recebê-las.</li>
        <li>A Mozzagenda faz backups diários e trabalha para manter o serviço no ar, sem garantia de disponibilidade contínua.</li>
      </ul>
      <h2>Contato</h2>
      <p>
        Dúvidas e pedidos: WhatsApp {COMPANY.phone} ou {COMPANY.email}.
      </p>
    </LegalPage>
  );
}
