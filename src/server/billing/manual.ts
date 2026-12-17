import type { BillingProvider, ChargeResult, InvoiceForProvider, WebhookEvent } from "./provider";

export class ManualBillingProvider implements BillingProvider {
  readonly name = "manual";
  async createCharge(invoice: InvoiceForProvider): Promise<ChargeResult> {
    const key = process.env.PLATFORM_PIX_KEY?.trim();
    const value = (invoice.amountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    return {
      paymentUrl: null,
      providerRef: null,
      instructions: key
        ? `Pague ${value} pelo Pix ${key} e mande o comprovante pelo WhatsApp. A baixa é feita em até 1 dia útil.`
        : `Fale com a gente pelo WhatsApp para pagar ${value}.`,
    };
  }
  async cancelCharge(): Promise<void> {}
  async parseWebhook(): Promise<WebhookEvent> {
    return { kind: "ignored" };
  }
}
