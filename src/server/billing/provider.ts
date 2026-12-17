/**
 * Cobrança da mensalidade da plataforma (SDD decisão 10, RF-32). Começa com o provider "manual":
 * o dono da plataforma recebe por Pix e marca a fatura como paga no /admin. Um gateway brasileiro
 * (Asaas, Mercado Pago) entra implementando esta mesma interface, sem mudar o resto.
 */
export type InvoiceForProvider = { id: string; tenantId: string; tenantName: string; amountCents: number; dueDate: string; email: string | null };

export type ChargeResult = {
  /** Link de pagamento do gateway (boleto/Pix/cartão). Nulo no manual. */
  paymentUrl: string | null;
  providerRef: string | null;
  /** Texto mostrado ao empreendedor em "Mensalidade". */
  instructions: string;
};

export type WebhookEvent = { kind: "paid"; providerRef: string; paidAt: Date } | { kind: "ignored" };

export interface BillingProvider {
  readonly name: string;
  createCharge(invoice: InvoiceForProvider): Promise<ChargeResult>;
  cancelCharge(providerRef: string): Promise<void>;
  /** Traduz a notificação do gateway. O manual não recebe notificações. */
  parseWebhook(body: unknown, headers: Headers): Promise<WebhookEvent>;
}
