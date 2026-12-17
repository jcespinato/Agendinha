import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointmentItems, appointments, customers, messages, professionals } from "@/db/schema";
import { audit } from "../audit";

export type Customer = typeof customers.$inferSelect;

export async function listCustomers(tenantId: string, opts: { q?: string; limit?: number } = {}) {
  const q = opts.q?.trim().replace(/[%_\\]/g, "");
  const digits = q?.replace(/\D/g, "");
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(
        and(
          isNull(customers.deletedAt),
          q ? or(ilike(customers.name, `%${q}%`), digits ? ilike(customers.phone, `%${digits}%`) : undefined) : undefined,
        ),
      )
      .orderBy(asc(customers.name))
      .limit(Math.min(opts.limit ?? 100, 500)),
  );
}

export async function getCustomer(tenantId: string, id: string): Promise<Customer | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
      .limit(1),
  );
  return row ?? null;
}

export async function updateCustomer(
  tenantId: string,
  id: string,
  patch: Partial<Pick<Customer, "name" | "email" | "notes" | "birthDate" | "tags">>,
  actorUserId: string,
): Promise<Customer | null> {
  return withTenant(tenantId, async (tx) => {
    const [before] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!before) return null;
    const [after] = await tx.update(customers).set(patch).where(eq(customers.id, id)).returning();
    await audit(tx, {
      tenantId,
      userId: actorUserId,
      action: "customer.update",
      entity: "customer",
      entityId: id,
      before: patch && Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Customer]])),
      after: patch,
    });
    return after;
  });
}

/** Faltas que deixam o cliente marcado como "atenção" (RF-20). */
export const NO_SHOW_ATTENTION = 3;

/** Lista com números de cada cliente: visitas, faltas, último atendimento e total gasto. */
export async function listCustomersWithStats(tenantId: string, opts: { q?: string; tag?: string; limit?: number } = {}) {
  const list = await listCustomers(tenantId, { q: opts.q, limit: opts.limit ?? 500 });
  const filtered = opts.tag ? list.filter((c) => c.tags.includes(opts.tag!)) : list;
  if (!filtered.length) return [];
  const stats = await withTenant(tenantId, (tx) =>
    tx
      .select({
        customerId: appointments.customerId,
        visits: sql<number>`count(*) filter (where ${appointments.status} = 'completed')::int`,
        noShows: sql<number>`count(*) filter (where ${appointments.status} = 'no_show')::int`,
        cancels: sql<number>`count(*) filter (where ${appointments.status} = 'cancelled')::int`,
        bookings: sql<number>`count(*) filter (where ${appointments.status} <> 'cancelled')::int`,
        spent: sql<number>`coalesce(sum(${appointments.totalCents}) filter (where ${appointments.status} = 'completed'), 0)::int`,
        last: sql<Date | null>`max(${appointments.startsAt}) filter (where ${appointments.status} = 'completed')`,
      })
      .from(appointments)
      .where(and(isNull(appointments.deletedAt), inArray(appointments.customerId, filtered.map((c) => c.id))))
      .groupBy(appointments.customerId),
  );
  return filtered.map((c) => {
    const s = stats.find((x) => x.customerId === c.id);
    return {
      ...c,
      visits: s?.visits ?? 0,
      noShows: s?.noShows ?? 0,
      cancels: s?.cancels ?? 0,
      /** Vezes que marcou (sem contar os cancelados). */
      bookings: s?.bookings ?? 0,
      spentCents: s?.spent ?? 0,
      lastVisit: s?.last ? new Date(s.last) : null,
      attention: (s?.noShows ?? 0) >= NO_SHOW_ATTENTION,
    };
  });
}

export async function customerHistory(tenantId: string, customerId: string) {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        status: appointments.status,
        totalCents: appointments.totalCents,
        paymentStatus: appointments.paymentStatus,
        professionalName: professionals.name,
        cancelReason: appointments.cancelReason,
      })
      .from(appointments)
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .where(and(eq(appointments.customerId, customerId), isNull(appointments.deletedAt)))
      .orderBy(desc(appointments.startsAt))
      .limit(200);
    const items = rows.length
      ? await tx
          .select({ appointmentId: appointmentItems.appointmentId, name: appointmentItems.name })
          .from(appointmentItems)
          .where(inArray(appointmentItems.appointmentId, rows.map((r) => r.id)))
      : [];
    return rows.map((r) => ({ ...r, services: items.filter((i) => i.appointmentId === r.id).map((i) => i.name) }));
  });
}

export async function setCustomerBlocked(tenantId: string, id: string, blocked: boolean, actorUserId: string) {
  await withTenant(tenantId, async (tx) => {
    await tx.update(customers).set({ blocked }).where(eq(customers.id, id));
    await audit(tx, { tenantId, userId: actorUserId, action: blocked ? "customer.block" : "customer.unblock", entity: "customer", entityId: id });
  });
}

// ---------------------------------------------------------------------------
// CSV (RF-20): exportar e importar. Separador ";" (padrão do Excel em pt-BR).
// ---------------------------------------------------------------------------

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Evita fórmulas ao abrir no Excel (injeção de CSV).
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function exportCustomersCsv(tenantId: string): Promise<string> {
  const list = await listCustomersWithStats(tenantId, { limit: 500 });
  const head = ["nome", "whatsapp", "email", "aniversario", "etiquetas", "atendimentos", "faltas", "total_gasto", "observacoes"];
  const lines = list.map((c) =>
    [c.name, c.phone, c.email, c.birthDate, c.tags.join(", "), c.visits, c.noShows, (c.spentCents / 100).toFixed(2).replace(".", ","), c.notes].map(csvCell).join(";"),
  );
  return "\uFEFF" + [head.join(";"), ...lines].join("\r\n");
}

/** Lê CSV com cabeçalho (nome; whatsapp/telefone; email; aniversario). Aceita "," ou ";". */
export function parseCustomersCsv(text: string) {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let cur: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      cur.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      cur.push(cell);
      rows.push(cur);
      cur = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || cur.length) {
    cur.push(cell);
    rows.push(cur);
  }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!header) return [];
  const norm = header.map((h) => h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const col = (...names: string[]) => norm.findIndex((h) => names.includes(h));
  const iName = col("nome", "name", "cliente");
  const iPhone = col("whatsapp", "telefone", "celular", "phone", "fone");
  const iEmail = col("email", "e-mail");
  const iBirth = col("aniversario", "nascimento", "data de nascimento");
  return body.map((r) => ({
    name: (r[iName] ?? "").trim(),
    phone: (r[iPhone] ?? "").trim(),
    email: iEmail >= 0 ? (r[iEmail] ?? "").trim() || null : null,
    birth: iBirth >= 0 ? (r[iBirth] ?? "").trim() || null : null,
  }));
}

/** Importa clientes; telefones já cadastrados são pulados. Devolve contagens. */
export async function importCustomers(tenantId: string, rows: ReturnType<typeof parseCustomersCsv>, actorUserId: string, normalize: (p: string) => string | null) {
  let created = 0;
  let skipped = 0;
  const invalid: number[] = [];
  await withTenant(tenantId, async (tx) => {
    const existing = new Set((await tx.select({ phone: customers.phone }).from(customers).where(isNull(customers.deletedAt))).map((c) => c.phone));
    for (const [i, r] of rows.entries()) {
      const phone = normalize(r.phone);
      if (!r.name || !phone) {
        invalid.push(i + 2);
        continue;
      }
      if (existing.has(phone)) {
        skipped++;
        continue;
      }
      const birth = r.birth?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      await tx.insert(customers).values({
        tenantId,
        name: r.name.slice(0, 120),
        phone,
        email: r.email,
        birthDate: birth ? `${birth[3]}-${birth[2]}-${birth[1]}` : /^\d{4}-\d{2}-\d{2}$/.test(r.birth ?? "") ? r.birth : null,
        source: "import",
      });
      existing.add(phone);
      created++;
    }
    await audit(tx, { tenantId, userId: actorUserId, action: "customer.import", entity: "customer", after: { created, skipped, invalid: invalid.length } });
  });
  return { created, skipped, invalid };
}

/** LGPD: tudo o que o negócio guarda sobre o cliente, para entregar a ele (RNF-07). */
export async function exportCustomerData(tenantId: string, id: string) {
  return withTenant(tenantId, async (tx) => {
    const [c] = await tx.select().from(customers).where(eq(customers.id, id));
    if (!c) return null;
    const appts = await tx.select().from(appointments).where(eq(appointments.customerId, id));
    const msgs = await tx.select({ kind: messages.kind, body: messages.body, status: messages.status, direction: messages.direction, createdAt: messages.createdAt }).from(messages).where(eq(messages.customerId, id));
    return {
      geradoEm: new Date().toISOString(),
      cliente: { nome: c.name, telefone: c.phone, email: c.email, nascimento: c.birthDate, observacoes: c.notes, etiquetas: c.tags, aceitaMensagens: c.messagesConsent, saiuEm: c.optedOutAt, criadoEm: c.createdAt },
      agendamentos: appts.map((a) => ({ inicio: a.startsAt, situacao: a.status, totalCentavos: a.totalCents, pagamento: a.paymentStatus })),
      mensagens: msgs,
    };
  });
}

/**
 * LGPD: anonimiza o cliente. Nome, telefone, e-mail, nascimento, observações e textos das
 * mensagens somem; ficam só os números (agendamentos e valores) para o financeiro do negócio.
 */
export async function anonymizeCustomer(tenantId: string, id: string, actorUserId: string) {
  await withTenant(tenantId, async (tx) => {
    const placeholder = `+999${randomUUID().replace(/\D/g, "").slice(0, 11)}`;
    await tx
      .update(customers)
      .set({ name: "Cliente anonimizado", phone: placeholder, email: null, birthDate: null, notes: null, tags: [], messagesConsent: false, optedOutAt: new Date(), chargesOff: true, deletedAt: new Date() })
      .where(eq(customers.id, id));
    await tx.update(messages).set({ body: "[apagado]", toPhone: placeholder }).where(eq(messages.customerId, id));
    await tx.update(appointments).set({ notes: null }).where(eq(appointments.customerId, id));
    await audit(tx, { tenantId, userId: actorUserId, action: "customer.anonymize", entity: "customer", entityId: id });
  });
}
