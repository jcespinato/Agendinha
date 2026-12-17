import { LegalPage } from "@/components/legal/LegalPage";

export const metadata = { title: "Termos de uso" };

export default function TermsPage() {
  return (
    <LegalPage title="Termos de uso">
      <p>Estes termos valem para quem contrata o Agendinha (o “empreendedor”) e para quem agenda pelos links dos negócios (o “cliente”).</p>
      <h2>O que é o serviço</h2>
      <p>O Agendinha é uma agenda online com lembretes e controle de pagamentos. Nenhum dinheiro passa pelo Agendinha: o cliente paga direto ao negócio (Pix, dinheiro ou cartão) e o sistema só registra.</p>
      <h2>Conta e mensalidade</h2>
      <ul>
        <li>O teste grátis dura 7 dias. Depois, a mensalidade é cobrada todo mês, de forma antecipada.</li>
        <li>Com a mensalidade vencida há mais de 7 dias, a conta é bloqueada até o pagamento. Os dados ficam guardados.</li>
        <li>O empreendedor pode pedir a exclusão do negócio a qualquer momento. Os dados são apagados em até 90 dias.</li>
      </ul>
      <h2>WhatsApp</h2>
      <p>O envio automático usa o WhatsApp comum do negócio por um gateway não oficial. O WhatsApp pode limitar ou bloquear números que mandam muitas mensagens. O Agendinha aplica limites de envio, horário de silêncio e opção de sair, mas não garante a entrega nem responde por bloqueios do número.</p>
      <h2>Responsabilidades</h2>
      <ul>
        <li>O empreendedor é responsável pelos dados que cadastra, pelos preços e pelo atendimento.</li>
        <li>O empreendedor só deve mandar mensagens para clientes que aceitaram recebê-las.</li>
        <li>O Agendinha faz backups diários e trabalha para manter o serviço no ar, sem garantia de disponibilidade contínua.</li>
      </ul>
      <h2>Contato</h2>
      <p>Dúvidas e pedidos: pelo WhatsApp comercial informado na página inicial.</p>
    </LegalPage>
  );
}
