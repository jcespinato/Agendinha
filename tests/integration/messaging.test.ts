import { type SQL, and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { appointments, customers, messages, tenants, whatsappConnections } from "@/db/schema";
import { cancelByToken, createBooking } from "@/server/booking";
import {
  handleInbound,
  joinWaitlist,
  loadAutomations,
  onAppointmentEvent,
  respectQuietHours,
  runScheduledAutomations,
  saveAutomation,
  sendDueMessages,
} from "@/server/messaging";
import { getTenantById, type Tenant } from "@/server/tenants";
import { setWhatsAppProvider } from "@/server/whatsapp";
import { startConnection } from "@/server/whatsapp/connection";
import { MemoryProvider } from "@/server/whatsapp/memory";
import { createTenantFixture, enableAllAutomations, type TenantFixture } from "./fixtures";

let F: TenantFixture;
let tenant: Tenant;
const wa = new MemoryProvider();
const NOW = new Date("2030-01-01T12:00:00Z"); // terça, 9h em São Paulo
let seq = 0;
const phone = () => `+5511977${String(100000 + seq++).padStart(6, "0")}`;
const book = (minute: number, p = phone(), date = "2030-01-07", now = NOW) =>
  createBooking(tenant, { serviceIds: [F.serviceId], date, minute, name: "Ana Cliente", phone: p, consent: true }, now);
const msgs = (where?: SQL) => withTenant(F.tenantId, (tx) => tx.select().from(messages).where(where));

beforeAll(async () => {
  setWhatsAppProvider(wa);
  F = await createTenantFixture("msg");
  await enableAllAutomations(F.tenantId);
  await platformDb().update(tenants).set({ whatsapp: "+5511900001111" }).where(eq(tenants.id, F.tenantId));
  tenant = (await getTenantById(F.tenantId))!;
  // A fixture já criou uma conexão de teste; recria pela função real.
  await withTenant(F.tenantId, (tx) => tx.delete(whatsappConnections));
});
afterAll(() => setWhatsAppProvider(undefined));

describe("eventos do agendamento", () => {
  it("novo agendamento gera confirmação ao cliente e aviso ao dono, sem duplicar", async () => {
    const r = await book(600);
    await onAppointmentEvent(tenant, r.appointmentId, "created", { manageUrl: `/${tenant.slug}/meu-horario/${r.manageToken}` });
    await onAppointmentEvent(tenant, r.appointmentId, "created");
    const list = await msgs(eq(messages.appointmentId, r.appointmentId));
    expect(list.map((m) => m.kind).sort()).toEqual(["confirmation", "owner_new"]);
    const conf = list.find((m) => m.kind === "confirmation")!;
    expect(conf.body).toContain("Ana");
    expect(conf.body).toContain("10:00");
    expect(conf.body).toContain(`/meu-horario/${r.manageToken}`);
    expect(list.find((m) => m.kind === "owner_new")!.toPhone).toBe("+5511900001111");
  });

  it("automação desligada não gera mensagem; texto personalizado é usado", async () => {
    await saveAutomation(F.tenantId, "owner_new", { enabled: false, template: "x" }, F.userId);
    await saveAutomation(F.tenantId, "confirmation", { enabled: true, template: "Oi {cliente}, até {hora}!" }, F.userId);
    const r = await book(660);
    await onAppointmentEvent(tenant, r.appointmentId, "created");
    const list = await msgs(eq(messages.appointmentId, r.appointmentId));
    expect(list.map((m) => m.kind)).toEqual(["confirmation"]);
    expect(list[0].body).toBe("Oi Ana, até 11:00!");
    await saveAutomation(F.tenantId, "owner_new", { enabled: true, template: "📅 Novo: {cliente}" }, F.userId);
  });
});

describe("silêncio noturno", () => {
  it("mensagem às 22h vai para as 8h do dia seguinte; às 7h vai para as 8h do mesmo dia", () => {
    const tz = "America/Sao_Paulo";
    expect(respectQuietHours(new Date("2030-01-01T01:00:00Z"), tz).toISOString()).toBe("2030-01-01T11:00:00.000Z"); // 22h → 8h
    expect(respectQuietHours(new Date("2030-01-01T10:00:00Z"), tz).toISOString()).toBe("2030-01-01T11:00:00.000Z"); // 7h → 8h
    expect(respectQuietHours(new Date("2030-01-01T15:00:00Z"), tz).toISOString()).toBe("2030-01-01T15:00:00.000Z"); // 12h fica
  });
});

describe("lembretes", () => {
  it("24h e 2h antes, uma vez só; quem marcou em cima da hora não recebe", async () => {
    const r = await book(900, phone(), "2030-01-07", new Date("2030-01-03T12:00:00Z")); // seg 15h, marcado 4 dias antes
    const lastMinute = await book(960, phone(), "2030-01-07", new Date("2030-01-07T17:00:00Z")); // marcado 1h antes
    // 2030-01-06 18:30Z = dom 15:30 local: dentro das 24h antes
    const t24 = new Date("2030-01-06T18:30:00Z");
    await runScheduledAutomations(tenant, t24);
    await runScheduledAutomations(tenant, t24);
    let list = await msgs(eq(messages.appointmentId, r.appointmentId));
    expect(list.filter((m) => m.kind === "reminder_24h")).toHaveLength(1);
    expect(list.filter((m) => m.kind === "reminder_2h")).toHaveLength(0);
    // 2h antes
    await runScheduledAutomations(tenant, new Date("2030-01-07T16:30:00Z"));
    list = await msgs(eq(messages.appointmentId, r.appointmentId));
    expect(list.filter((m) => m.kind === "reminder_2h")).toHaveLength(1);
    expect(await msgs(and(eq(messages.appointmentId, lastMinute.appointmentId), eq(messages.kind, "reminder_2h")))).toHaveLength(0);
  });
});

describe("envio", () => {
  it("sem WhatsApp conectado as mensagens esperam; conectado, envia; falha tenta de novo", async () => {
    // As mensagens de evento foram criadas no relógio real. Enviando 11h depois, nenhuma está
    // presa no silêncio noturno (no máximo ~11h) nem vencida (12h): o teste não depende da hora.
    const later = () => new Date(Date.now() + 11 * 3600_000);
    const before = await sendDueMessages(tenant, later(), { pauseMs: () => 0 });
    expect(before).toEqual({ sent: 0, failed: 0 });

    const { state } = await startConnection(tenant, F.userId);
    expect(state).toBe("connected");
    wa.failNext = 1;
    const at = later();
    const r1 = await sendDueMessages(tenant, at, { pauseMs: () => 0 });
    expect(r1.failed).toBe(1);
    expect(r1.sent).toBeGreaterThan(0);
    const queued = await msgs(and(eq(messages.status, "queued"), eq(messages.direction, "out")));
    const retry = queued.find((m) => m.attempts === 1)!;
    expect(retry.error).toContain("falha simulada");
    expect(retry.scheduledFor.getTime()).toBeGreaterThan(at.getTime());
    // Esse número recebeu (ou é justamente a mensagem que falhou e vai de novo): depende da hora em que o teste roda.
    expect(wa.sent.some((s) => s.to === "+5511900001111") || retry.toPhone === "+5511900001111").toBe(true);
  });

  it("cliente que mandou SAIR não recebe; 1 confirma; 2 cancela; tudo com resposta", async () => {
    const p1 = phone();
    const r = await book(720, p1);
    const now = new Date("2030-01-02T12:00:00Z");
    const confirm = await handleInbound(tenant, p1, "1", "in-1", now);
    expect(confirm.outcome).toBe("confirmed");
    const [a] = await withTenant(F.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(a.confirmedAt).not.toBeNull();

    const cancel = await handleInbound(tenant, p1, "2", "in-2", now);
    expect(cancel.outcome).toBe("cancelled");
    const [b] = await withTenant(F.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(b.status).toBe("cancelled");

    const stop = await handleInbound(tenant, p1, "SAIR", "in-3", now);
    expect(stop.outcome).toBe("opted_out");
    const [c] = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.phone, p1)));
    expect(c.optedOutAt).not.toBeNull();
    // Nova confirmação para quem saiu não é gerada
    const r2 = await book(780, p1);
    await onAppointmentEvent(tenant, r2.appointmentId, "created");
    expect(await msgs(and(eq(messages.appointmentId, r2.appointmentId), eq(messages.kind, "confirmation")))).toHaveLength(0);
    // Respostas foram para a fila
    const replies = await msgs(and(eq(messages.kind, "reply"), eq(messages.toPhone, p1)));
    expect(replies).toHaveLength(3);
  });

  it("cancelar pelo WhatsApp em cima da hora é recusado com orientação", async () => {
    const p = phone();
    await book(1020, p); // 17h do dia 7
    const late = await handleInbound(tenant, p, "cancelar", "in-late", new Date("2030-01-07T19:30:00Z")); // 16h30 local
    expect(late.outcome).toBe("too_late");
  });

  it("falha do WhatsApp nunca desfaz o agendamento", async () => {
    setWhatsAppProvider({ ...wa, name: "broken", sendText: () => Promise.reject(new Error("fora do ar")) } as unknown as MemoryProvider);
    const r = await book(1050);
    await onAppointmentEvent(tenant, r.appointmentId, "created");
    await sendDueMessages(tenant, new Date(Date.now() + 11 * 3600_000), { pauseMs: () => 0 });
    const [a] = await withTenant(F.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(a.status).toBe("confirmed");
    setWhatsAppProvider(wa);
  });
});

describe("lista de espera", () => {
  it("quem espera o dia recebe aviso quando um horário é cancelado (uma vez)", async () => {
    const waiting = phone();
    await joinWaitlist(tenant, { name: "Espera", phone: waiting, date: "2030-01-14", serviceIds: [F.serviceId], consent: true });
    const r = await book(600, phone(), "2030-01-14");
    await cancelByToken(tenant, r.manageToken!, null, NOW);
    await onAppointmentEvent(tenant, r.appointmentId, "cancelled");
    await onAppointmentEvent(tenant, r.appointmentId, "cancelled");
    expect(await msgs(and(eq(messages.kind, "waitlist"), eq(messages.toPhone, waiting)))).toHaveLength(1);
  });
});

describe("WhatsApp oficial (Meta)", () => {
  it("manda o modelo aprovado com as variáveis, sem precisar de QR code, e a resposta volta para o negócio certo", async () => {
    const { routeInboundPhone } = await import("@/server/messaging");
    const sent: { to: string; name: string; params: Record<string, string> }[] = [];
    const texts: string[] = [];
    const cloud = {
      name: "cloud",
      ensureInstance: async () => {},
      connect: async () => ({ qr: null, state: "connected" as const }),
      state: async () => "connected" as const,
      logout: async () => {},
      sendText: async (_i: string, _to: string, text: string) => (texts.push(text), { id: "t" }),
      sendTemplate: async (_i: string, to: string, t: { name: string; params: Record<string, string> }) => (sent.push({ to, name: t.name, params: t.params }), { id: "m" }),
    };
    process.env.WHATSAPP_PROVIDER = "cloud";
    setWhatsAppProvider(cloud);
    try {
      const G = await createTenantFixture("cloud");
      await enableAllAutomations(G.tenantId);
      const g = (await getTenantById(G.tenantId))!;
      await withTenant(G.tenantId, (tx) => tx.delete(whatsappConnections)); // sem conexão nenhuma
      const p = phone();
      const r = await createBooking(g, { serviceIds: [G.serviceId], date: "2030-01-07", minute: 600, name: "Bia Nuvem", phone: p, consent: true }, NOW);
      await onAppointmentEvent(g, r.appointmentId, "created");
      const [conf] = await withTenant(G.tenantId, (tx) => tx.select().from(messages).where(and(eq(messages.appointmentId, r.appointmentId), eq(messages.kind, "confirmation"))));
      expect(conf.body).toMatch(/^Olá, Bia! Seu horário na /); // histórico guarda o texto do modelo
      expect(conf.vars?.cliente).toBe("Bia");
      await sendDueMessages(g, new Date(Date.now() + 11 * 3600_000), { pauseMs: () => 0 });
      const mine = sent.find((s) => s.to === p)!;
      expect(mine.name).toBe("agd_confirmacao");
      expect(mine.params).toMatchObject({ cliente: "Bia", hora: "10:00", negocio: g.name });

      // Resposta "1" chega no número único e vai para este negócio
      expect((await routeInboundPhone(p))?.id).toBe(G.tenantId);
      expect(await routeInboundPhone("+5511900000000")).toBeNull();
      const res = await handleInbound(g, p, "1", "wamid.1");
      expect(res.outcome).toBe("confirmed");
      await sendDueMessages(g, new Date(Date.now() + 11 * 3600_000), { pauseMs: () => 0 });
      expect(texts.some((t) => t.startsWith("Confirmado!"))).toBe(true); // resposta é texto livre (janela de 24h)
    } finally {
      delete process.env.WHATSAPP_PROVIDER;
      setWhatsAppProvider(wa);
    }
  });
});

describe("automações padrão", () => {
  it("negócio novo vem só com lembrete 24h, lembrete 2h e sumidos ligados", async () => {
    const N = await createTenantFixture("padrao");
    const map = await withTenant(N.tenantId, (tx) => loadAutomations(tx));
    const on = [...map.values()].filter((a) => a.enabled).map((a) => a.kind).sort();
    expect(on).toEqual(["missing", "reminder_24h", "reminder_2h"]);
  });
});

describe("respostas ao lembrete", () => {
  it("'não' cancela o próximo horário; sem resposta, ele continua confirmado", async () => {
    const p = phone();
    const r = await book(600, p, "2030-01-14");
    const [before] = await withTenant(F.tenantId, (tx) => tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(before.status).toBe("confirmed");
    await handleInbound(tenant, p, "Não, não vou poder", "wamid.nao", new Date("2030-01-13T12:00:00Z"));
    const [after] = await withTenant(F.tenantId, (tx) => tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(after.status).toBe("cancelled");
  });
});
