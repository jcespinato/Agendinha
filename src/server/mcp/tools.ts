import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { aiCommands, appointmentItems, appointments, customers, professionals, services, timeOff } from "@/db/schema";
import { normalizePhone, formatPhone } from "@/lib/phone";
import { formatInZone, localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { audit } from "../audit";
import { BookingError, cancelAppointment, createBooking, dayBounds, getAvailability, rescheduleAppointment } from "../booking";
import { missingCustomers, onAppointmentEvent } from "../messaging";
import { bookingMessage } from "../public-api";
import type { Tenant } from "../tenants";
import { cashReport, PAYMENT_METHODS, receivables, registerPayment, loadComanda, type PaymentMethod } from "../finance";
import { parseBRL } from "@/lib/money";

/**
 * Ferramentas do assistente (SDD §5.4). Toda escrita tem dois passos: sem `confirmar=true`
 * a ferramenta só devolve a prévia do que vai fazer. Nomes ambíguos viram erro com as opções,
 * para o assistente perguntar ao dono. Toda chamada fica registrada em ai_commands.
 */

export type ToolCtx = { tenant: Tenant; userId: string; clientId: string; now?: Date };

export class ToolError extends Error {
  constructor(
    message: string,
    public readonly options?: unknown[],
  ) {
    super(message);
  }
}

type Args = Record<string, unknown>;
type Tool = {
  name: string;
  description: string;
  write: boolean;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  run: (args: Args, ctx: ToolCtx) => Promise<Record<string, unknown>>;
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const confirmProp = { confirmar: { type: "boolean", description: "Use true só depois que o dono aprovar a prévia." } };

/** Aceita "hoje", "amanhã", AAAA-MM-DD ou DD/MM[/AAAA]. */
export function parseDate(v: unknown, tz: string, now = new Date()): string {
  const s = str(v).toLowerCase();
  const today = localDateKey(now, tz);
  if (!s || s === "hoje") return today;
  if (s === "amanha" || s === "amanhã") return localDateKey(new Date(now.getTime() + 864e5), tz);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s);
  if (m) {
    let y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
    const candidate = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (!m[3] && candidate < today) y += 1;
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  throw new ToolError(`Data não entendida: "${str(v)}". Use AAAA-MM-DD, DD/MM, hoje ou amanhã.`);
}

export function parseTime(v: unknown): number {
  const m = /^(\d{1,2})(?:[:hH](\d{2}))?$/.exec(str(v));
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) throw new ToolError(`Hora não entendida: "${str(v)}". Use HH:MM.`);
  return Number(m[1]) * 60 + Number(m[2] ?? 0);
}

type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];

async function resolveService(tx: Tx, v: unknown) {
  const q = str(v);
  if (!q) throw new ToolError("Diga qual serviço.");
  const rows = await tx
    .select({ id: services.id, name: services.name, durationMinutes: services.durationMinutes, priceCents: services.priceCents })
    .from(services)
    .where(and(isNull(services.deletedAt), eq(services.active, true), or(sql`${services.id}::text = ${q}`, ilike(services.name, `%${q}%`))));
  const exact = rows.filter((r) => r.name.toLowerCase() === q.toLowerCase() || r.id === q);
  if (exact.length === 1) return exact[0];
  if (rows.length === 1) return rows[0];
  if (!rows.length) throw new ToolError(`Nenhum serviço parecido com "${q}".`, (await tx.select({ name: services.name }).from(services).where(and(isNull(services.deletedAt), eq(services.active, true)))).map((r) => r.name));
  throw new ToolError(`Mais de um serviço parecido com "${q}". Qual deles?`, rows.map((r) => r.name));
}

async function resolveProfessional(tx: Tx, v: unknown) {
  const q = str(v);
  if (!q) return null;
  const rows = await tx
    .select({ id: professionals.id, name: professionals.name })
    .from(professionals)
    .where(and(isNull(professionals.deletedAt), eq(professionals.active, true), or(sql`${professionals.id}::text = ${q}`, ilike(professionals.name, `%${q}%`))));
  if (rows.length === 1) return rows[0];
  if (!rows.length) throw new ToolError(`Nenhum profissional parecido com "${q}".`);
  throw new ToolError(`Mais de um profissional parecido com "${q}". Qual deles?`, rows.map((r) => r.name));
}

async function appointmentSummary(tx: Tx, tenant: Tenant, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ToolError("Informe o id do agendamento (use ver_agenda).");
  const [a] = await tx
    .select({ id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, customer: customers.name, professional: professionals.name })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(and(eq(appointments.id, id), isNull(appointments.deletedAt)));
  if (!a) throw new ToolError("Agendamento não encontrado.");
  const items = await tx.select({ name: appointmentItems.name }).from(appointmentItems).where(eq(appointmentItems.appointmentId, id));
  return { ...a, quando: formatInZone(a.startsAt, "EEE dd/MM 'às' HH:mm", tenant.timezone), servicos: items.map((i) => i.name).join(" + ") };
}

const TOOLS: Tool[] = [
  {
    name: "ver_agenda",
    description: "Lista os agendamentos de um dia (padrão: hoje), com id, hora, cliente, serviços, profissional e situação.",
    write: false,
    inputSchema: { type: "object", properties: { data: { type: "string", description: "hoje, amanhã, AAAA-MM-DD ou DD/MM" } } },
    async run(args, { tenant, now }) {
      const date = parseDate(args.data, tenant.timezone, now);
      const { from, to } = dayBounds(date, tenant.timezone);
      return withTenant(tenant.id, async (tx) => {
        const rows = await tx
          .select({ id: appointments.id, startsAt: appointments.startsAt, status: appointments.status, payment: appointments.paymentStatus, totalCents: appointments.totalCents, customer: customers.name, phone: customers.phone, professional: professionals.name })
          .from(appointments)
          .innerJoin(customers, eq(customers.id, appointments.customerId))
          .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
          .where(and(isNull(appointments.deletedAt), sql`${appointments.startsAt} >= ${from} and ${appointments.startsAt} < ${to}`))
          .orderBy(asc(appointments.startsAt));
        const out = [];
        for (const r of rows) {
          const items = await tx.select({ name: appointmentItems.name }).from(appointmentItems).where(eq(appointmentItems.appointmentId, r.id));
          out.push({ id: r.id, hora: formatInZone(r.startsAt, "HH:mm", tenant.timezone), cliente: r.customer, telefone: formatPhone(r.phone), servicos: items.map((i) => i.name).join(" + "), profissional: r.professional, situacao: r.status, pagamento: r.payment, valor: brl(r.totalCents) });
        }
        return { data: date, total: out.length, agendamentos: out };
      });
    },
  },
  {
    name: "horarios_livres",
    description: "Horários livres de um dia para um serviço (e opcionalmente um profissional).",
    write: false,
    inputSchema: { type: "object", properties: { data: { type: "string" }, servico: { type: "string", description: "Nome do serviço" }, profissional: { type: "string" } }, required: ["servico"] },
    async run(args, { tenant, now }) {
      const date = parseDate(args.data, tenant.timezone, now);
      const { svc, pro } = await withTenant(tenant.id, async (tx) => ({ svc: await resolveService(tx, args.servico), pro: await resolveProfessional(tx, args.profissional) }));
      const { slots } = await getAvailability(tenant, { serviceIds: [svc.id], professionalId: pro?.id ?? null, date }, { now, panel: true });
      return { data: date, servico: svc.name, profissional: pro?.name ?? "qualquer", horarios: slots.map((s) => hhmm(s.minute)) };
    },
  },
  {
    name: "buscar_cliente",
    description: "Procura clientes por nome ou telefone (até 5).",
    write: false,
    inputSchema: { type: "object", properties: { busca: { type: "string" } }, required: ["busca"] },
    async run(args, { tenant }) {
      const q = str(args.busca);
      if (q.length < 2) throw new ToolError("Digite pelo menos 2 letras ou números.");
      const digits = q.replace(/\D/g, "");
      const rows = await withTenant(tenant.id, (tx) =>
        tx
          .select({ id: customers.id, name: customers.name, phone: customers.phone, blocked: customers.blocked })
          .from(customers)
          .where(and(isNull(customers.deletedAt), or(ilike(customers.name, `%${q}%`), digits.length >= 4 ? ilike(customers.phone, `%${digits}%`) : undefined)))
          .orderBy(asc(customers.name))
          .limit(5),
      );
      return { clientes: rows.map((r) => ({ id: r.id, nome: r.name, telefone: formatPhone(r.phone), bloqueado: r.blocked })) };
    },
  },
  {
    name: "listar_servicos",
    description: "Lista os serviços ativos com duração e preço.",
    write: false,
    inputSchema: { type: "object", properties: {} },
    async run(_args, { tenant }) {
      const rows = await withTenant(tenant.id, (tx) =>
        tx.select({ name: services.name, d: services.durationMinutes, p: services.priceCents }).from(services).where(and(isNull(services.deletedAt), eq(services.active, true))).orderBy(asc(services.sortOrder), asc(services.name)),
      );
      return { servicos: rows.map((r) => ({ nome: r.name, duracao_min: r.d, preco: brl(r.p) })) };
    },
  },
  {
    name: "criar_agendamento",
    description: "Marca um horário para um cliente. Sem confirmar=true devolve só a prévia.",
    write: true,
    inputSchema: {
      type: "object",
      properties: { cliente_nome: { type: "string" }, cliente_telefone: { type: "string" }, servico: { type: "string" }, data: { type: "string" }, hora: { type: "string", description: "HH:MM" }, profissional: { type: "string" }, ...confirmProp },
      required: ["cliente_nome", "cliente_telefone", "servico", "data", "hora"],
    },
    async run(args, { tenant, userId, now }) {
      const date = parseDate(args.data, tenant.timezone, now);
      const minute = parseTime(args.hora);
      const name = str(args.cliente_nome);
      const phone = normalizePhone(str(args.cliente_telefone));
      if (name.length < 2) throw new ToolError("Informe o nome do cliente.");
      if (!phone) throw new ToolError("Telefone inválido. Use DDD + número.");
      const { svc, pro } = await withTenant(tenant.id, async (tx) => ({ svc: await resolveService(tx, args.servico), pro: await resolveProfessional(tx, args.profissional) }));
      const { slots } = await getAvailability(tenant, { serviceIds: [svc.id], professionalId: pro?.id ?? null, date }, { now, panel: true });
      if (!slots.some((s) => s.minute === minute)) throw new ToolError(`${hhmm(minute)} não está livre em ${date}.`, slots.slice(0, 8).map((s) => hhmm(s.minute)));
      const preview = { cliente: name, telefone: formatPhone(phone), servico: svc.name, data: date, hora: hhmm(minute), profissional: pro?.name ?? "quem estiver livre", valor: brl(svc.priceCents) };
      if (args.confirmar !== true) return { previa: true, mensagem: "Confira com o dono e chame de novo com confirmar=true.", ...preview };
      const r = await createBooking(tenant, { serviceIds: [svc.id], professionalId: pro?.id ?? null, date, minute, name, phone, consent: false, origin: "muse", userId }, now);
      await onAppointmentEvent(tenant, r.appointmentId, "created", { manageUrl: r.manageToken ? `/${tenant.slug}/meu-horario/${r.manageToken}` : null, byOwner: true }).catch(() => {});
      return { feito: true, agendamento_id: r.appointmentId, ...preview, profissional: r.professionalName };
    },
  },
  {
    name: "cancelar_agendamento",
    description: "Cancela um agendamento pelo id. Sem confirmar=true devolve só a prévia.",
    write: true,
    inputSchema: { type: "object", properties: { agendamento_id: { type: "string" }, motivo: { type: "string" }, ...confirmProp }, required: ["agendamento_id"] },
    async run(args, { tenant, userId }) {
      const id = str(args.agendamento_id);
      const a = await withTenant(tenant.id, (tx) => appointmentSummary(tx, tenant, id));
      if (a.status === "cancelled") throw new ToolError("Esse agendamento já está cancelado.");
      const preview = { cliente: a.customer, quando: a.quando, servicos: a.servicos, profissional: a.professional };
      if (args.confirmar !== true) return { previa: true, mensagem: "Confira com o dono e chame de novo com confirmar=true.", ...preview };
      await cancelAppointment(tenant, id, str(args.motivo) || null, { origin: "muse", userId });
      await onAppointmentEvent(tenant, id, "cancelled", { byOwner: true }).catch(() => {});
      return { feito: true, ...preview };
    },
  },
  {
    name: "remarcar_agendamento",
    description: "Muda dia/hora de um agendamento. Sem confirmar=true devolve só a prévia.",
    write: true,
    inputSchema: { type: "object", properties: { agendamento_id: { type: "string" }, data: { type: "string" }, hora: { type: "string" }, ...confirmProp }, required: ["agendamento_id", "data", "hora"] },
    async run(args, { tenant, userId, now }) {
      const id = str(args.agendamento_id);
      const date = parseDate(args.data, tenant.timezone, now);
      const minute = parseTime(args.hora);
      const a = await withTenant(tenant.id, (tx) => appointmentSummary(tx, tenant, id));
      const preview = { cliente: a.customer, de: a.quando, para: `${date} às ${hhmm(minute)}`, servicos: a.servicos };
      if (args.confirmar !== true) return { previa: true, mensagem: "Confira com o dono e chame de novo com confirmar=true.", ...preview };
      await rescheduleAppointment(tenant, id, { date, minute }, { origin: "muse", userId }, now);
      await onAppointmentEvent(tenant, id, "rescheduled", { byOwner: true }).catch(() => {});
      return { feito: true, ...preview };
    },
  },
  {
    name: "bloquear_horario",
    description: "Bloqueia um período da agenda (compromisso, folga). Sem confirmar=true devolve só a prévia.",
    write: true,
    inputSchema: { type: "object", properties: { data: { type: "string" }, inicio: { type: "string" }, fim: { type: "string" }, profissional: { type: "string" }, motivo: { type: "string" }, ...confirmProp }, required: ["data", "inicio", "fim"] },
    async run(args, { tenant, userId, now }) {
      const date = parseDate(args.data, tenant.timezone, now);
      const start = parseTime(args.inicio);
      const end = parseTime(args.fim);
      if (end <= start) throw new ToolError("O fim precisa ser depois do início.");
      const pro = await withTenant(tenant.id, (tx) => resolveProfessional(tx, args.profissional));
      const preview = { data: date, de: hhmm(start), ate: hhmm(end), profissional: pro?.name ?? "negócio inteiro", motivo: str(args.motivo) || null };
      if (args.confirmar !== true) return { previa: true, mensagem: "Confira com o dono e chame de novo com confirmar=true.", ...preview };
      await withTenant(tenant.id, async (tx) => {
        const [row] = await tx
          .insert(timeOff)
          .values({ tenantId: tenant.id, professionalId: pro?.id ?? null, kind: "block", startsAt: zonedDateTimeToUtc(date, start, tenant.timezone), endsAt: zonedDateTimeToUtc(date, end, tenant.timezone), reason: preview.motivo })
          .returning({ id: timeOff.id });
        await audit(tx, { tenantId: tenant.id, userId, origin: "muse", action: "time_off.create", entity: "time_off", entityId: row.id, after: preview });
      });
      return { feito: true, ...preview };
    },
  },
  {
    name: "clientes_sumidos",
    description: "Clientes que passaram do tempo de retorno e não têm horário marcado.",
    write: false,
    inputSchema: { type: "object", properties: { dias: { type: "number", description: "Padrão 45" } } },
    async run(args, { tenant, now }) {
      const days = typeof args.dias === "number" && args.dias > 0 ? Math.min(365, Math.floor(args.dias)) : 45;
      const rows = await withTenant(tenant.id, (tx) => missingCustomers(tx, days, now));
      return { total: rows.length, clientes: rows.slice(0, 20).map((r) => ({ nome: r.name, telefone: formatPhone(r.phone), ultima_visita: localDateKey(r.lastVisit, tenant.timezone) })) };
    },
  },
  {
    name: "a_receber",
    description: "Quem está devendo: atendimentos concluídos com saldo em aberto, agrupados por vencimento.",
    write: false,
    inputSchema: { type: "object", properties: {} },
    async run(_args, { tenant, now }) {
      const list = await receivables(tenant, now);
      return {
        total: brl(list.reduce((s, r) => s + r.balanceCents, 0)),
        itens: list.slice(0, 30).map((r) => ({ agendamento_id: r.appointmentId, cliente: r.customerName, valor: brl(r.balanceCents), atendido_em: r.serviceDate, vence: r.dueDate, situacao: r.group })),
      };
    },
  },
  {
    name: "registrar_pagamento",
    description: "Registra um pagamento recebido (Pix, dinheiro, cartão) num agendamento. Sem confirmar=true devolve só a prévia.",
    write: true,
    inputSchema: {
      type: "object",
      properties: { agendamento_id: { type: "string" }, valor: { type: "string", description: "Ex.: 45,00. Vazio = tudo o que falta." }, forma: { type: "string", enum: PAYMENT_METHODS }, ...confirmProp },
      required: ["agendamento_id", "forma"],
    },
    async run(args, { tenant, userId }) {
      const id = str(args.agendamento_id);
      const method = str(args.forma) as PaymentMethod;
      if (!PAYMENT_METHODS.includes(method)) throw new ToolError("Forma inválida.", PAYMENT_METHODS);
      const c = /^[0-9a-f-]{36}$/i.test(id) ? await loadComanda(tenant, id) : null;
      if (!c) throw new ToolError("Agendamento não encontrado.");
      const cents = str(args.valor) ? parseBRL(str(args.valor)) : c.balance;
      if (!cents || cents <= 0) throw new ToolError("Valor inválido ou nada a receber.");
      const preview = { cliente: c.customerName, valor: brl(cents), forma: method, falta_antes: brl(c.balance) };
      if (args.confirmar !== true) return { previa: true, mensagem: "Confira com o dono e chame de novo com confirmar=true.", ...preview };
      const r = await registerPayment(tenant, id, { amountCents: cents, method }, { userId, origin: "muse" });
      return { feito: true, ...preview, situacao: r.status };
    },
  },
  {
    name: "resumo_financeiro",
    description: "Recebido, despesas e lucro de um período (padrão: mês atual), por forma de pagamento.",
    write: false,
    inputSchema: { type: "object", properties: { de: { type: "string" }, ate: { type: "string" } } },
    async run(args, { tenant, now }) {
      const today = localDateKey(now ?? new Date(), tenant.timezone);
      const from = args.de ? parseDate(args.de, tenant.timezone, now) : `${today.slice(0, 8)}01`;
      const to = args.ate ? parseDate(args.ate, tenant.timezone, now) : today;
      const r = await cashReport(tenant, from, to);
      return { de: from, ate: to, recebido: brl(r.received), despesas: brl(r.spent), lucro: brl(r.profit), por_forma: Object.fromEntries(Object.entries(r.byMethod).map(([k, v]) => [k, brl(v)])) };
    },
  },
];

export const toolList = () => TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));

export function registerTool(tool: Tool) {
  if (!TOOLS.some((t) => t.name === tool.name)) TOOLS.push(tool);
}

/** Executa a ferramenta e registra em ai_commands. Erros esperados viram isError com opções. */
export async function callTool(name: string, args: Args, ctx: ToolCtx) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { isError: true, content: [{ type: "text", text: `Ferramenta desconhecida: ${name}` }] };
  let result: Record<string, unknown>;
  let ok = true;
  try {
    result = await tool.run(args ?? {}, ctx);
  } catch (err) {
    ok = false;
    if (err instanceof ToolError) result = { erro: err.message, ...(err.options ? { opcoes: err.options } : {}) };
    else if (err instanceof BookingError) result = { erro: bookingMessage(err.code) };
    else {
      console.error(err);
      result = { erro: "Erro interno. Tente de novo." };
    }
  }
  await withTenant(ctx.tenant.id, (tx) =>
    tx.insert(aiCommands).values({ tenantId: ctx.tenant.id, userId: ctx.userId, clientId: ctx.clientId, tool: name, args: args ?? {}, confirmed: tool.write && args?.confirmar === true, ok, result }),
  ).catch((e) => console.error("ai_commands", e));
  return { isError: !ok, content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result };
}
