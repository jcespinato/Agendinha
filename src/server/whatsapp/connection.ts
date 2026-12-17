import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { whatsappConnections } from "@/db/schema";
import { audit } from "../audit";
import { instanceName } from "../messaging";
import type { Tenant } from "../tenants";
import { whatsapp } from ".";
import type { ConnectionState } from "./provider";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

export async function getConnection(tenantId: string) {
  const [row] = await withTenant(tenantId, (tx) => tx.select().from(whatsappConnections).limit(1));
  return row ?? null;
}

/**
 * Prepara a instância no gateway e devolve o QR code. Cada chamada gera um segredo novo para o
 * webhook (o antigo deixa de valer), que vai só na URL configurada no gateway.
 */
export async function startConnection(tenant: Tenant, userId: string) {
  const secret = randomBytes(24).toString("base64url");
  const instance = instanceName(tenant.id);
  const base = (process.env.WHATSAPP_WEBHOOK_BASE ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const provider = whatsapp();
  await provider.ensureInstance(instance, `${base}/api/v1/webhooks/whatsapp/${tenant.id}/${secret}`);
  const { qr, state } = await provider.connect(instance);
  await withTenant(tenant.id, async (tx) => {
    const values = { tenantId: tenant.id, provider: provider.name, instanceName: instance, webhookSecretHash: sha(secret), status: state, lastStatusAt: new Date() };
    await tx
      .insert(whatsappConnections)
      .values(values)
      .onConflictDoUpdate({ target: whatsappConnections.tenantId, set: { provider: values.provider, instanceName: instance, webhookSecretHash: values.webhookSecretHash, status: state, lastStatusAt: values.lastStatusAt } });
    await audit(tx, { tenantId: tenant.id, userId, action: "whatsapp.connect", entity: "whatsapp" });
  });
  return { qr, state };
}

export async function refreshConnection(tenant: Tenant): Promise<ConnectionState> {
  const conn = await getConnection(tenant.id);
  if (!conn) return "disconnected";
  const state = await whatsapp().state(conn.instanceName).catch(() => conn.status);
  await setState(tenant.id, state);
  return state;
}

export async function setState(tenantId: string, state: ConnectionState) {
  await withTenant(tenantId, (tx) => tx.update(whatsappConnections).set({ status: state, lastStatusAt: new Date() }));
}

export async function disconnect(tenant: Tenant, userId: string) {
  const conn = await getConnection(tenant.id);
  if (!conn) return;
  await whatsapp().logout(conn.instanceName).catch(() => {});
  await withTenant(tenant.id, async (tx) => {
    await tx.update(whatsappConnections).set({ status: "disconnected", lastStatusAt: new Date() }).where(eq(whatsappConnections.id, conn.id));
    await audit(tx, { tenantId: tenant.id, userId, action: "whatsapp.disconnect", entity: "whatsapp" });
  });
}

/** Confere o segredo do webhook (comparação pelo hash). */
export async function checkWebhookSecret(tenantId: string, secret: string) {
  const conn = await getConnection(tenantId);
  return !!conn && conn.webhookSecretHash === sha(secret);
}
