import { LegalPage } from "@/components/legal/LegalPage";
import { COMPANY } from "@/lib/company";

export const metadata = { title: "Política de privacidade" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de privacidade">
      <p>Esta política segue a Lei Geral de Proteção de Dados (Lei 13.709/2018). Cada negócio é o controlador dos dados dos seus clientes; a Mozzagenda ({COMPANY.legalName}, CNPJ {COMPANY.cnpj}) é a operadora que guarda e processa esses dados em nome dele. Contato sobre dados pessoais: {COMPANY.email}.</p>
      <h2>Quais dados</h2>
      <ul>
        <li>Do cliente que agenda: nome, WhatsApp, horários marcados, pagamentos registrados e, se ele informar, e-mail e data de nascimento.</li>
        <li>Do empreendedor: nome, e-mail, telefone e dados do negócio.</li>
        <li>Registros técnicos: endereço IP e navegador, para segurança e prevenção de abuso.</li>
      </ul>
      <h2>Para que usamos</h2>
      <ul>
        <li>Marcar, lembrar, remarcar e cancelar horários.</li>
        <li>Mensagens de relacionamento (agradecimento, aniversário, convite para voltar) só para quem aceitou recebê-las. Responder SAIR para de enviar.</li>
        <li>Controle de pagamentos do negócio.</li>
      </ul>
      <h2>Compartilhamento</h2>
      <p>Os dados não são vendidos nem usados para publicidade. Eles ficam no servidor da Mozzagenda e passam pelo WhatsApp (Meta) só para entregar as mensagens.</p>
      <h2>Seus direitos</h2>
      <p>O cliente pode pedir ao negócio uma cópia dos seus dados ou que eles sejam apagados. O painel tem os botões “Baixar dados do cliente” e “Anonimizar cliente” para isso. Os valores de atendimentos já feitos podem ser mantidos sem identificação, para a contabilidade do negócio.</p>
      <h2>Segurança</h2>
      <p>Senhas guardadas com hash forte, conexões com HTTPS, cada negócio isolado dos outros no banco de dados e backups diários.</p>
    </LegalPage>
  );
}
