import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne, notInArray, sql } from "drizzle-orm";
import { platformDb, withTenant, type Tx } from "@/db/client";
import {
  appointmentItems,
  appointments,
  automations,
  customers,
  memberships,
  messages,
  professionals,
  services,
  tenants,
  users,
  waitlist,
  whatsappConnections,
} from "@/db/schema";
import { formatPhone, waLink } from "@/lib/phone";
import { formatInZone, localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { audit } from "./audit";
import { canChange } from "./booking";
import type { Tenant } from "./tenants";
import { whatsapp } from "./whatsapp";

/**
 * Mensagens e automações (Fase 2, SDD §5.3). Tudo passa pela tabela `messages`, que é a caixa de
 * saída: os eventos e o relógio (tick do worker) só INSEREM mensagens com uma chave única;
 * o envio é outro passo, que respeita silêncio noturno, limites e opt-out.
 */

// ---------------------------------------------------------------------------
// Automações: tipos, textos padrão e variáveis
// ---------------------------------------------------------------------------

export const AUTOMATIONS = {
  confirmation: {
    template: "Olá, {cliente}! Seu horário na {negocio} está marcado: {data} às {hora} ({servicos}, com {profissional}). Para ver, cancelar ou remarcar: {link}",
    config: {},
  },
  reminder_24h: {
    template: "Oi, {cliente}! Lembrete: {data} às {hora} você tem {servicos} na {negocio}. Responda 1 para CONFIRMAR ou 2 para CANCELAR.",
    config: { hoursBefore: 24 },
  },
  reminder_2h: {
    template: "{cliente}, daqui a pouco, às {hora}, é o seu horário na {negocio}. Até já! Se não puder vir, responda 2.",
    config: { hoursBefore: 2 },
  },
  reschedule: {
    template: "{cliente}, seu horário na {negocio} mudou para {data} às {hora}. Detalhes: {link}",
    config: {},
  },
  cancel: {
    template: "{cliente}, seu horário de {data} às {hora} na {negocio} foi cancelado. Para marcar de novo: {agendar}",
    config: {},
  },
  post_service: {
    template: "Obrigado pela visita, {cliente}! Foi um prazer te atender na {negocio}. Quando quiser voltar, é só agendar: {agendar}",
    config: { hoursAfter: 3 },
  },
  no_show: {
    template: "{cliente}, sentimos sua falta hoje na {negocio}. Aconteceu alguma coisa? Para remarcar: {agendar}",
    config: {},
  },
  missing: {
    template: "Oi, {cliente}! Faz tempo que você não vem na {negocio}. Que tal agendar? {agendar}",
    config: { days: 30, hour: 10 },
  },
  birthday: {
    template: "Feliz aniversário, {cliente}! 🎉 Um abraço de toda a equipe da {negocio}.",
    config: { hour: 9 },
  },
  waitlist: {
    template: "{cliente}, abriu um horário no dia {data} na {negocio}! Corre para garantir: {agendar}",
    config: {},
  },
  owner_new: {
    template: "📅 Novo agendamento: {cliente} ({telefone}) · {servicos} · {data} às {hora} com {profissional}.",
    config: {},
  },
  owner_cancel: {
    template: "❌ Cancelado: {cliente} · {data} às {hora} ({servicos}).{motivo}",
    config: {},
  },
  owner_reschedule: {
    template: "🔁 Remarcado: {cliente} agora em {data} às {hora} ({servicos}).",
    config: {},
  },
  owner_confirmed: {
    template: "✅ {cliente} confirmou {data} às {hora}.",
    config: {},
  },
  daily_summary: {
    template: "Bom dia! Hoje na {negocio}: {quantidade} atendimentos, previsão de {valor}. Primeiro horário: {primeiro}.",
    config: { hour: 7 },
  },
} as const;

export type AutomationKind = keyof typeof AUTOMATIONS;
export const OWNER_KINDS = new Set<AutomationKind>(["owner_new", "owner_cancel", "owner_reschedule", "owner_confirmed", "daily_summary"]);
/** Mensagens de relacionamento: só para quem aceitou receber mensagens. */
const MARKETING = new Set<AutomationKind>(["post_service", "missing", "birthday", "no_show"]);

export const QUIET_START = 21;
export const QUIET_END = 8;
export const LIMIT_PER_HOUR = 40;
export const LIMIT_PER_DAY = 400;
/** Sem conexão por mais tempo que isso, a mensagem deixa de valer (o dono usa os botões wa.me). */
const EXPIRE_AFTER_MS = 12 * 60 * 60_000;

export function render(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

type AutoRow = { kind: string; enabled: boolean; template: string; config: Record<string, number> };

export async function loadAutomations(tx: Tx): Promise<Map<AutomationKind, AutoRow>> {
  const rows = await tx.select().from(automations);
  const map = new Map<AutomationKind, AutoRow>();
  for (const [kind, def] of Object.entries(AUTOMATIONS) as [AutomationKind, (typeof AUTOMATIONS)[AutomationKind]][]) {
    const row = rows.find((r) => r.kind === kind);
    map.set(kind, {
      kind,
      enabled: row?.enabled ?? true,
      template: row?.template ?? def.template,
      config: { ...def.config, ...((row?.config as Record<string, number>) ?? {}) },
    });
  }
  return map;
}

export async function saveAutomation(tenantId: string, kind: AutomationKind, patch: { enabled: boolean; template: string; config?: Record<string, number> }, userId: string) {
  await withTenant(tenantId, async (tx) => {
    const values = { tenantId, kind, enabled: patch.enabled, template: patch.template, config: { ...AUTOMATIONS[kind].config, ...(patch.config ?? {}) } };
    await tx.insert(automations).values(values).onConflictDoUpdate({ target: [automations.tenantId, automations.kind], set: { enabled: values.enabled, template: values.template, config: values.config } });
    await audit(tx, { tenantId, userId, action: "automation.update", entity: "automation", after: values });
  });
}

// ---------------------------------------------------------------------------
// Silêncio noturno e agendamento do envio
// ---------------------------------------------------------------------------

/** Empurra para as 8h se cair entre 21h e 8h no fuso do negócio. */
export function respectQuietHours(at: Date, tz: string): Date {
  const local = formatInZone(at, "H", tz);
  const hour = Number(local);
  if (hour >= QUIET_END && hour < QUIET_START) return at;
  const day = localDateKey(at, tz);
  const target = hour >= QUIET_START ? localDateKey(new Date(at.getTime() + 12 * 3600_000), tz) : day;
  return zonedDateTimeToUtc(target, QUIET_END * 60, tz);
}

type Enqueue = {
  tenant: Tenant;
  kind: AutomationKind | "manual" | "reply";
  toPhone: string;
  body: string;
  customerId?: string | null;
  appointmentId?: string | null;
  dedupeKey?: string | null;
  at?: Date;
  toOwner?: boolean;
};

export async function enqueueMessage(tx: Tx, m: Enqueue) {
  const at = m.at ?? new Date();
  const scheduledFor = m.toOwner ? at : respectQuietHours(at, m.tenant.timezone);
  const rows = await tx
    .insert(messages)
    .values({
      tenantId: m.tenant.id,
      kind: m.kind,
      toPhone: m.toPhone,
      body: m.body,
      customerId: m.customerId ?? null,
      appointmentId: m.appointmentId ?? null,
      dedupeKey: m.dedupeKey ?? null,
      scheduledFor,
      toOwner: m.toOwner ?? false,
    })
    .onConflictDoNothing()
    .returning({ id: messages.id });
  return rows[0]?.id ?? null;
}

// ---------------------------------------------------------------------------
// Dados de um agendamento para os textos
// ---------------------------------------------------------------------------

async function apptVars(tx: Tx, tenant: Tenant, appointmentId: string) {
  const [a] = await tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      createdAt: appointments.createdAt,
      totalCents: appointments.totalCents,
      cancelReason: appointments.cancelReason,
      manageTokenHash: appointments.manageTokenHash,
      customerId: customers.id,
      customerName: customers.name,
      customerPhone: customers.phone,
      consent: customers.messagesConsent,
      optedOutAt: customers.optedOutAt,
      professionalName: professionals.name,
    })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, appointmentId));
  if (!a) return null;
  const items = await tx.select({ name: appointmentItems.name }).from(appointmentItems).where(eq(appointmentItems.appointmentId, a.id)).orderBy(asc(appointmentItems.sortOrder));
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const tz = tenant.timezone;
  return {
    a,
    vars: {
      cliente: a.customerName.split(" ")[0],
      telefone: formatPhone(a.customerPhone),
      negocio: tenant.name,
      data: formatInZone(a.startsAt, "EEEE, dd/MM", tz),
      hora: formatInZone(a.startsAt, "HH:mm", tz),
      servicos: items.map((i) => i.name).join(" + "),
      profissional: a.professionalName,
      agendar: `${base}/${tenant.slug}`,
      link: `${base}/${tenant.slug}/meus-horarios`,
      motivo: a.cancelReason ? ` Motivo: ${a.cancelReason}` : "",
    },
  };
}

/** WhatsApps que recebem os avisos do dono: o WhatsApp do negócio, senão o telefone dos donos. */
async function ownerPhones(tenant: Tenant): Promise<string[]> {
  if (tenant.whatsapp) return [tenant.whatsapp];
  const owners = await withTenant(tenant.id, (tx) => tx.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.role, "owner")));
  if (!owners.length) return [];
  const rows = await platformDb().select({ phone: users.phone }).from(users).where(inArray(users.id, owners.map((o) => o.userId)));
  return rows.map((r) => r.phone).filter((p): p is string => !!p);
}

export type AppointmentEvent = "created" | "cancelled" | "rescheduled" | "confirmed" | "no_show";

/**
 * Chamado depois de criar, cancelar, remarcar, confirmar ou marcar falta. Gera as mensagens
 * para o cliente e o aviso ao dono. Nunca lança: falha de mensagem não pode desfazer o agendamento.
 */
export async function onAppointmentEvent(tenant: Tenant, appointmentId: string, event: AppointmentEvent, opts: { manageUrl?: string | null; byOwner?: boolean; skipCustomer?: boolean } = {}) {
  try {
    const owners = await ownerPhones(tenant);
    await withTenant(tenant.id, async (tx) => {
      const info = await apptVars(tx, tenant, appointmentId);
      if (!info) return;
      const { a, vars } = info;
      if (opts.manageUrl) vars.link = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}${opts.manageUrl}`;
      const auto = await loadAutomations(tx);
      const stamp = a.startsAt.toISOString();
      const toCustomer = async (kind: AutomationKind) => {
        const cfg = auto.get(kind)!;
        if (!cfg.enabled || a.optedOutAt || opts.skipCustomer) return;
        if (MARKETING.has(kind) && !a.consent) return;
        await enqueueMessage(tx, { tenant, kind, toPhone: a.customerPhone, body: render(cfg.template, vars), customerId: a.customerId, appointmentId: a.id, dedupeKey: `${kind}:${a.id}:${stamp}` });
      };
      const toOwner = async (kind: AutomationKind) => {
        const cfg = auto.get(kind)!;
        if (!cfg.enabled || opts.byOwner) return;
        for (const phone of owners) {
          await enqueueMessage(tx, { tenant, kind, toPhone: phone, body: render(cfg.template, vars), appointmentId: a.id, dedupeKey: `${kind}:${a.id}:${stamp}:${phone}`, toOwner: true });
        }
      };
      if (event === "created") {
        await toCustomer("confirmation");
        await toOwner("owner_new");
      } else if (event === "cancelled") {
        await toCustomer("cancel");
        await toOwner("owner_cancel");
      } else if (event === "rescheduled") {
        await toCustomer("reschedule");
        await toOwner("owner_reschedule");
      } else if (event === "confirmed") {
        await toOwner("owner_confirmed");
      } else if (event === "no_show") {
        await toCustomer("no_show");
      }
    });
    if (event === "cancelled" || event === "rescheduled") await notifyWaitlist(tenant, appointmentId);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", msg: "mensagens do agendamento", err: String(err), appointmentId }));
  }
}

// ---------------------------------------------------------------------------
// Lista de espera (RF-10)
// ---------------------------------------------------------------------------

export async function joinWaitlist(tenant: Tenant, input: { name: string; phone: string; date: string; serviceIds: string[]; professionalId?: string | null; consent: boolean }) {
  return withTenant(tenant.id, async (tx) => {
    // Os serviços precisam ser deste negócio (o RLS só mostra os dele).
    const found = await tx.select({ id: services.id }).from(services).where(and(inArray(services.id, input.serviceIds), isNull(services.deletedAt)));
    if (found.length !== new Set(input.serviceIds).size) return null;
    let [c] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.phone, input.phone), isNull(customers.deletedAt)));
    if (!c) [c] = await tx.insert(customers).values({ tenantId: tenant.id, name: input.name, phone: input.phone, messagesConsent: input.consent }).returning({ id: customers.id });
    const [w] = await tx
      .insert(waitlist)
      .values({ tenantId: tenant.id, customerId: c.id, date: input.date, serviceIds: input.serviceIds, professionalId: input.professionalId ?? null })
      .returning({ id: waitlist.id });
    return w.id;
  });
}

/** Quando um horário é liberado, avisa quem está na espera daquele dia (uma vez cada). */
export async function notifyWaitlist(tenant: Tenant, appointmentId: string) {
  await withTenant(tenant.id, async (tx) => {
    const [a] = await tx.select({ startsAt: appointments.startsAt }).from(appointments).where(eq(appointments.id, appointmentId));
    if (!a) return;
    const date = localDateKey(a.startsAt, tenant.timezone);
    const waiting = await tx
      .select({ id: waitlist.id, customerId: waitlist.customerId, name: customers.name, phone: customers.phone, optedOutAt: customers.optedOutAt })
      .from(waitlist)
      .innerJoin(customers, eq(customers.id, waitlist.customerId))
      .where(and(eq(waitlist.date, date), isNull(waitlist.notifiedAt), isNull(waitlist.deletedAt)));
    const cfg = (await loadAutomations(tx)).get("waitlist")!;
    if (!cfg.enabled) return;
    const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
    for (const w of waiting) {
      if (w.optedOutAt) continue;
      await enqueueMessage(tx, {
        tenant,
        kind: "waitlist",
        toPhone: w.phone,
        customerId: w.customerId,
        body: render(cfg.template, { cliente: w.name.split(" ")[0], negocio: tenant.name, data: formatInZone(a.startsAt, "dd/MM", tenant.timezone), agendar: `${base}/${tenant.slug}` }),
        dedupeKey: `waitlist:${w.id}`,
      });
      await tx.update(waitlist).set({ notifiedAt: new Date() }).where(eq(waitlist.id, w.id));
    }
  });
}

// ---------------------------------------------------------------------------
// Relógio: lembretes, pós-atendimento, sumidos, aniversários e resumo do dia
// ---------------------------------------------------------------------------

/** Gera as mensagens que já deveriam existir. Idempotente: pode rodar a cada minuto. */
export async function runScheduledAutomations(tenant: Tenant, now = new Date()) {
  const tz = tenant.timezone;
  const owners = await ownerPhones(tenant);
  let created = 0;
  await withTenant(tenant.id, async (tx) => {
    const auto = await loadAutomations(tx);
    const add = async (m: Omit<Enqueue, "tenant">) => {
      if (await enqueueMessage(tx, { tenant, ...m })) created++;
    };

    // Lembretes: 24h e 2h antes. Não lembra quem marcou há menos de 3h do horário (acabou de marcar).
    for (const kind of ["reminder_24h", "reminder_2h"] as const) {
      const cfg = auto.get(kind)!;
      if (!cfg.enabled) continue;
      const hours = cfg.config.hoursBefore ?? AUTOMATIONS[kind].config.hoursBefore;
      const upcoming = await tx
        .select({ id: appointments.id, startsAt: appointments.startsAt, createdAt: appointments.createdAt })
        .from(appointments)
        .where(
          and(
            isNull(appointments.deletedAt),
            inArray(appointments.status, ["pending", "confirmed"]),
            gt(appointments.startsAt, now),
            lte(appointments.startsAt, new Date(now.getTime() + hours * 3600_000)),
          ),
        );
      for (const u of upcoming) {
        if (u.startsAt.getTime() - u.createdAt.getTime() < 3 * 3600_000) continue;
        // O de 24h não sai se já está perto demais (o de 2h cobre).
        if (kind === "reminder_24h" && u.startsAt.getTime() - now.getTime() < 3 * 3600_000) continue;
        const info = await apptVars(tx, tenant, u.id);
        if (!info || info.a.optedOutAt) continue;
        // Lembrete na madrugada chegaria tarde: manda no fim da tarde anterior se cair no silêncio.
        await add({ kind, toPhone: info.a.customerPhone, customerId: info.a.customerId, appointmentId: u.id, body: render(cfg.template, info.vars), dedupeKey: `${kind}:${u.id}:${u.startsAt.toISOString()}` });
      }
    }

    // Pós-atendimento: X horas depois do fim, para atendimentos concluídos nas últimas 24h.
    const post = auto.get("post_service")!;
    if (post.enabled) {
      const after = (post.config.hoursAfter ?? 3) * 3600_000;
      const done = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(and(eq(appointments.status, "completed"), lte(appointments.endsAt, new Date(now.getTime() - after)), gt(appointments.endsAt, new Date(now.getTime() - after - 24 * 3600_000))));
      for (const d of done) {
        const info = await apptVars(tx, tenant, d.id);
        if (!info || info.a.optedOutAt || !info.a.consent) continue;
        await add({ kind: "post_service", toPhone: info.a.customerPhone, customerId: info.a.customerId, appointmentId: d.id, body: render(post.template, info.vars), dedupeKey: `post_service:${d.id}` });
      }
    }

    const localHour = Number(formatInZone(now, "H", tz));
    const today = localDateKey(now, tz);
    const base = (process.env.APP_URL ?? "").replace(/\/$/, "");

    // Clientes sumidos: uma vez por dia, no horário configurado.
    const missing = auto.get("missing")!;
    if (missing.enabled && localHour === (missing.config.hour ?? 10)) {
      for (const c of await missingCustomers(tx, missing.config.days ?? 30, now)) {
        if (!c.consent || c.optedOutAt) continue;
        await add({
          kind: "missing",
          toPhone: c.phone,
          customerId: c.id,
          body: render(missing.template, { cliente: c.name.split(" ")[0], negocio: tenant.name, agendar: `${base}/${tenant.slug}` }),
          // No máximo um convite por cliente a cada 30 dias.
          dedupeKey: `missing:${c.id}:${Math.floor(now.getTime() / (30 * 864e5))}`,
        });
      }
    }

    // Aniversários
    const bday = auto.get("birthday")!;
    if (bday.enabled && localHour === (bday.config.hour ?? 9)) {
      const mmdd = today.slice(5);
      const list = await tx
        .select({ id: customers.id, name: customers.name, phone: customers.phone, consent: customers.messagesConsent, optedOutAt: customers.optedOutAt })
        .from(customers)
        .where(and(isNull(customers.deletedAt), sql`to_char(${customers.birthDate}, 'MM-DD') = ${mmdd}`));
      for (const c of list) {
        if (!c.consent || c.optedOutAt) continue;
        await add({ kind: "birthday", toPhone: c.phone, customerId: c.id, body: render(bday.template, { cliente: c.name.split(" ")[0], negocio: tenant.name }), dedupeKey: `birthday:${c.id}:${today}` });
      }
    }

    // Resumo do dia para o dono
    const summary = auto.get("daily_summary")!;
    if (summary.enabled && localHour === (summary.config.hour ?? 7) && owners.length) {
      const dayAppts = await tx
        .select({ startsAt: appointments.startsAt, totalCents: appointments.totalCents })
        .from(appointments)
        .where(
          and(
            isNull(appointments.deletedAt),
            ne(appointments.status, "cancelled"),
            gte(appointments.startsAt, zonedDateTimeToUtc(today, 0, tz)),
            lt(appointments.startsAt, zonedDateTimeToUtc(today, 1440, tz)),
          ),
        )
        .orderBy(asc(appointments.startsAt));
      const value = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(dayAppts.reduce((s, x) => s + x.totalCents, 0) / 100);
      for (const phone of owners) {
        await add({
          kind: "daily_summary",
          toPhone: phone,
          toOwner: true,
          body: render(summary.template, { negocio: tenant.name, quantidade: dayAppts.length, valor: value, primeiro: dayAppts[0] ? formatInZone(dayAppts[0].startsAt, "HH:mm", tz) : "nenhum" }),
          dedupeKey: `daily_summary:${today}:${phone}`,
        });
      }
    }
  });
  return created;
}

/** Clientes cujo último atendimento concluído passou de X dias (ou do retorno do serviço) e sem horário futuro (RF-43). */
export async function missingCustomers(tx: Tx, defaultDays: number, now = new Date()) {
  const res = await tx.execute<{ id: string; name: string; phone: string; consent: boolean; opted_out_at: Date | null; last_visit: Date; days: number }>(sql`
    with last as (
      select a.customer_id, max(a.starts_at) as last_visit,
             min(coalesce(s.return_after_days, ${defaultDays})) as days
        from appointments a
        join appointment_items i on i.appointment_id = a.id
        join services s on s.id = i.service_id
       where a.status = 'completed' and a.deleted_at is null
       group by a.customer_id
    )
    select c.id, c.name, c.phone, c.messages_consent as consent, c.opted_out_at, l.last_visit, l.days
      from last l join customers c on c.id = l.customer_id
     where c.deleted_at is null
       and l.last_visit < ${now}::timestamptz - (l.days || ' days')::interval
       and not exists (
         select 1 from appointments f
          where f.customer_id = c.id and f.deleted_at is null and f.status in ('pending','confirmed') and f.starts_at > ${now}
       )
     order by l.last_visit asc
     limit 500`);
  return res.rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, consent: r.consent, optedOutAt: r.opted_out_at, lastVisit: new Date(r.last_visit), days: Number(r.days) }));
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

export function instanceName(tenantId: string) {
  return `agd-${tenantId.replace(/-/g, "").slice(0, 20)}`;
}

/**
 * Envia as mensagens vencidas de um negócio, respeitando os limites por hora e por dia.
 * Sem conexão: as mensagens esperam (e vencem depois de 12h, viram "skipped").
 */
export async function sendDueMessages(tenant: Tenant, now = new Date(), opts: { pauseMs?: () => number } = {}) {
  const provider = whatsapp();
  let sent = 0;
  let failed = 0;
  await withTenant(tenant.id, async (tx) => {
    const [conn] = await tx.select().from(whatsappConnections).limit(1);
    // Vencidas sem conexão
    await tx
      .update(messages)
      .set({ status: "skipped", error: "WhatsApp desconectado" })
      .where(and(eq(messages.status, "queued"), lt(messages.scheduledFor, new Date(now.getTime() - EXPIRE_AFTER_MS))));
    if (!conn || conn.status !== "connected") return;

    const counts = await tx.execute<{ hour: number; day: number }>(sql`
      select count(*) filter (where sent_at > ${new Date(now.getTime() - 3600_000)})::int as hour,
             count(*) filter (where sent_at > ${new Date(now.getTime() - 864e5)})::int as day
        from messages where status = 'sent' and direction = 'out'`);
    let budget = Math.min(LIMIT_PER_HOUR - counts.rows[0].hour, LIMIT_PER_DAY - counts.rows[0].day);
    if (budget <= 0) return;

    const due = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.status, "queued"), eq(messages.direction, "out"), lte(messages.scheduledFor, now)))
      .orderBy(asc(messages.scheduledFor))
      .limit(Math.min(budget, 50));
    const optedOut = new Set(
      (await tx.select({ phone: customers.phone }).from(customers).where(sql`${customers.optedOutAt} is not null`)).map((c) => c.phone),
    );
    for (const m of due) {
      if (budget-- <= 0) break;
      if (!m.toOwner && optedOut.has(m.toPhone) && m.kind !== "reply") {
        await tx.update(messages).set({ status: "skipped", error: "Cliente pediu para não receber (SAIR)" }).where(eq(messages.id, m.id));
        continue;
      }
      try {
        const r = await provider.sendText(conn.instanceName, m.toPhone, m.body);
        await tx.update(messages).set({ status: "sent", sentAt: new Date(), providerMessageId: r.id, attempts: m.attempts + 1, error: null }).where(eq(messages.id, m.id));
        sent++;
      } catch (err) {
        const attempts = m.attempts + 1;
        await tx
          .update(messages)
          .set({
            attempts,
            error: String((err as Error).message ?? err).slice(0, 300),
            status: attempts >= 5 ? "failed" : "queued",
            // Retentativa com espera crescente: 1, 2, 4, 8 minutos.
            scheduledFor: new Date(now.getTime() + 2 ** (attempts - 1) * 60_000),
          })
          .where(eq(messages.id, m.id));
        failed++;
      }
      // Intervalo aleatório entre envios para não parecer robô.
      const pause = opts.pauseMs ? opts.pauseMs() : 1500 + Math.random() * 3500;
      if (pause > 0) await new Promise((r) => setTimeout(r, pause));
    }
  });
  return { sent, failed };
}

// ---------------------------------------------------------------------------
// Respostas do cliente (webhook): 1 confirma, 2 cancela, SAIR para de receber
// ---------------------------------------------------------------------------

const CONFIRM = /^\s*(1|sim|confirmo|confirmar|confirmado|ok)\b/i;
const CANCEL = /^\s*(2|cancelar|cancela|cancelo|n[aã]o vou)\b/i;
const STOP = /^\s*(sair|parar|stop|descadastrar)\s*$/i;

export async function handleInbound(tenant: Tenant, fromE164: string, text: string, providerMessageId: string | null, now = new Date()) {
  type Outcome = "confirmed" | "cancelled" | "opted_out" | "too_late" | "none";
  let outcome = "none" as Outcome;
  let appointmentId: string | null = null;
  await withTenant(tenant.id, async (tx) => {
    const [c] = await tx.select().from(customers).where(and(eq(customers.phone, fromE164), isNull(customers.deletedAt)));
    await tx.insert(messages).values({ tenantId: tenant.id, direction: "in", customerId: c?.id ?? null, toPhone: fromE164, kind: "inbound", body: text.slice(0, 2000), status: "sent", sentAt: now, providerMessageId });
    if (!c) return;
    const reply = (body: string, key: string) => enqueueMessage(tx, { tenant, kind: "reply", toPhone: fromE164, customerId: c.id, body, dedupeKey: `reply:${key}:${providerMessageId ?? now.getTime()}`, toOwner: true });

    if (STOP.test(text)) {
      await tx.update(customers).set({ optedOutAt: now }).where(eq(customers.id, c.id));
      await reply(`Pronto, ${c.name.split(" ")[0]}. Você não vai mais receber mensagens automáticas da ${tenant.name}.`, "stop");
      outcome = "opted_out";
      return;
    }
    const [next] = await tx
      .select({ id: appointments.id, startsAt: appointments.startsAt, status: appointments.status })
      .from(appointments)
      .where(and(eq(appointments.customerId, c.id), isNull(appointments.deletedAt), inArray(appointments.status, ["pending", "confirmed"]), gt(appointments.startsAt, now)))
      .orderBy(asc(appointments.startsAt))
      .limit(1);
    if (!next) return;
    appointmentId = next.id;
    const when = formatInZone(next.startsAt, "dd/MM 'às' HH:mm", tenant.timezone);
    if (CONFIRM.test(text)) {
      await tx.update(appointments).set({ status: "confirmed", confirmedAt: now }).where(eq(appointments.id, next.id));
      await audit(tx, { tenantId: tenant.id, origin: "customer", action: "appointment.confirm_whatsapp", entity: "appointment", entityId: next.id });
      await reply(`Confirmado! Te esperamos ${when}. 😉`, "confirm");
      outcome = "confirmed";
    } else if (CANCEL.test(text)) {
      if (!canChange(tenant, next.startsAt, now)) {
        await reply(`Seu horário é ${when} e já passou do prazo para cancelar por aqui. Por favor, fale direto com a gente.`, "late");
        outcome = "too_late";
        return;
      }
      await tx.update(appointments).set({ status: "cancelled", cancelledAt: now, cancelReason: "Cancelado pelo WhatsApp" }).where(eq(appointments.id, next.id));
      await audit(tx, { tenantId: tenant.id, origin: "customer", action: "appointment.cancel_whatsapp", entity: "appointment", entityId: next.id });
      await reply(`Cancelado. Quando quiser, é só marcar de novo: ${(process.env.APP_URL ?? "").replace(/\/$/, "")}/${tenant.slug}`, "cancel");
      outcome = "cancelled";
    }
  });
  const final = outcome as Outcome;
  if (appointmentId && final === "confirmed") await onAppointmentEvent(tenant, appointmentId, "confirmed");
  if (appointmentId && final === "cancelled") {
    // A mensagem de cancelamento ao cliente já foi a resposta; só avisa o dono e a lista de espera.
    await onAppointmentEvent(tenant, appointmentId, "cancelled", { skipCustomer: true });
  }
  return { outcome: final, appointmentId: appointmentId as string | null };
}

// ---------------------------------------------------------------------------
// Fallback sem conexão: link wa.me com o texto pronto (§5.3)
// ---------------------------------------------------------------------------

export function fallbackLink(phone: string, body: string) {
  return waLink(phone, body);
}

/** Negócios ativos (para o worker percorrer). Tabela de plataforma, sem RLS. */
export async function activeTenants(): Promise<Tenant[]> {
  return platformDb()
    .select()
    .from(tenants)
    .where(and(isNull(tenants.deletedAt), notInArray(tenants.status, ["suspended"])));
}
