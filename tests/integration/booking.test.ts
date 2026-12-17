import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { appointments, customers, professionalServices, professionals, services, tenants, timeOff, workingHours } from "@/db/schema";
import { BookingError, cancelByToken, registerCustomer, createBooking, findByToken, getAvailability, getCalendar, getServicesForDay, rescheduleAppointment } from "@/server/booking";
import { getTenantById, type Tenant } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/**
 * Reserva ponta a ponta (critério da Fase 1): regras do motor + banco, concorrência,
 * idempotência, cancelar e remarcar pelo link.
 */
let F: TenantFixture;
let tenant: Tenant;
let pro2: string;
const MONDAY = "2030-01-07"; // segunda-feira
const NOW = new Date("2030-01-01T12:00:00Z");
let phoneSeq = 0;
const phone = () => `+5511988${String(100000 + phoneSeq++).padStart(6, "0")}`;

const base = (over: Partial<Parameters<typeof createBooking>[1]> = {}) => ({
  serviceIds: [F.serviceId],
  date: MONDAY,
  minute: 10 * 60,
  name: "Maria Teste",
  phone: phone(),
  consent: true,
  ...over,
});

beforeAll(async () => {
  F = await createTenantFixture("book");
  // Fixture: profissional 1 trabalha seg 9h–18h, serviço de 30 min.
  pro2 = await withTenant(F.tenantId, async (tx) => {
    const [p] = await tx.insert(professionals).values({ tenantId: F.tenantId, name: "Segunda Pessoa" }).returning();
    await tx.insert(workingHours).values({ tenantId: F.tenantId, professionalId: p.id, weekday: 1, startMinute: 540, endMinute: 720 });
    await tx.insert(professionalServices).values({ tenantId: F.tenantId, professionalId: p.id, serviceId: F.serviceId });
    return p.id;
  });
  tenant = (await getTenantById(F.tenantId))!;
});

describe("horários livres", () => {
  it("lista horários dentro da jornada e respeita a antecedência", async () => {
    const r = await getAvailability(tenant, { serviceIds: [F.serviceId], date: MONDAY }, { now: NOW });
    expect(r.slots[0].minute).toBe(540);
    expect(r.slots.at(-1)!.minute).toBe(1050); // 17:30–18:00
    expect(r.slots.find((s) => s.minute === 600)!.professionalIds.sort()).toEqual([F.professionalId, pro2].sort());
  });
  it("calendário: segunda livre, domingo sem expediente", async () => {
    const days = await getCalendar(tenant, { from: "2030-01-06", days: 2 }, NOW);
    expect(days).toEqual([
      { date: "2030-01-06", status: "closed" },
      { date: "2030-01-07", status: "free" },
    ]);
  });
  it("serviços com horário no dia", async () => {
    const list = await getServicesForDay(tenant, MONDAY, null, NOW);
    expect(list.find((s) => s.id === F.serviceId)?.available).toBe(true);
    const sunday = await getServicesForDay(tenant, "2030-01-06", null, NOW);
    expect(sunday.find((s) => s.id === F.serviceId)?.available).toBe(false);
  });
});

describe("criar reserva", () => {
  it("cria cliente, agendamento, itens e link de gerenciamento", async () => {
    const p = phone();
    const r = await createBooking(tenant, base({ minute: 9 * 60, phone: p, professionalId: F.professionalId }), NOW);
    expect(r.status).toBe("confirmed");
    expect(r.manageToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(r.services).toEqual([expect.objectContaining({ priceCents: 5000, durationMinutes: 30 })]);
    expect(r.startsAt.toISOString()).toBe("2030-01-07T12:00:00.000Z");
    const [c] = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.phone, p)));
    expect(c.name).toBe("Maria Teste");
    expect(c.messagesConsent).toBe(true);
    // O mesmo telefone reaproveita o cliente
    await createBooking(tenant, base({ minute: 11 * 60, phone: p, name: "Outro Nome" }), NOW);
    const again = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.phone, p)));
    expect(again).toHaveLength(1);
  });

  it("recusa horário fora da jornada, no passado ou com serviço de outro negócio", async () => {
    await expect(createBooking(tenant, base({ minute: 19 * 60 }), NOW)).rejects.toMatchObject({ code: "slot_unavailable" });
    await expect(createBooking(tenant, base({ date: "2029-12-31" }), NOW)).rejects.toMatchObject({ code: "slot_unavailable" });
    const other = await createTenantFixture("bookother");
    await expect(createBooking(tenant, base({ serviceIds: [other.serviceId] }), NOW)).rejects.toMatchObject({ code: "invalid_services" });
  });

  it("concorrência: 10 clientes no mesmo horário com o mesmo profissional → só 1 confirma", async () => {
    const tries = Array.from({ length: 10 }, () =>
      createBooking(tenant, base({ minute: 14 * 60, professionalId: F.professionalId }), NOW),
    );
    const results = await Promise.allSettled(tries);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    for (const f of failed) {
      expect(f.reason).toBeInstanceOf(BookingError);
      expect(f.reason.code).toBe("slot_unavailable");
    }
    // e o erro sugere outros horários
    expect(failed[0].reason.suggestions.length).toBeGreaterThan(0);
  });

  it("\"qualquer profissional\" distribui: 2 reservas no mesmo horário ficam com pessoas diferentes", async () => {
    const a = await createBooking(tenant, base({ minute: 10 * 60 + 30 }), NOW);
    const b = await createBooking(tenant, base({ minute: 10 * 60 + 30 }), NOW);
    expect(a.professionalName).not.toBe(b.professionalName);
    await expect(createBooking(tenant, base({ minute: 10 * 60 + 30 }), NOW)).rejects.toMatchObject({ code: "slot_unavailable" });
  });

  it("idempotência: a mesma chave devolve o mesmo agendamento", async () => {
    const key = `idem-${Date.now()}`;
    const a = await createBooking(tenant, base({ minute: 15 * 60, idempotencyKey: key }), NOW);
    const b = await createBooking(tenant, base({ minute: 15 * 60, idempotencyKey: key }), NOW);
    expect(b.appointmentId).toBe(a.appointmentId);
  });

  it("bloqueio do negócio inteiro tira o horário", async () => {
    await withTenant(F.tenantId, (tx) =>
      tx.insert(timeOff).values({ tenantId: F.tenantId, professionalId: null, startsAt: new Date("2030-01-07T19:00:00Z"), endsAt: new Date("2030-01-07T20:00:00Z") }),
    );
    await expect(createBooking(tenant, base({ minute: 16 * 60 }), NOW)).rejects.toMatchObject({ code: "slot_unavailable" });
  });

  it("negócio com aprovação manual cria como pendente", async () => {
    await platformDb().update(tenants).set({ requireManualApproval: true }).where(eq(tenants.id, F.tenantId));
    const t2 = (await getTenantById(F.tenantId))!;
    const r = await createBooking(t2, base({ minute: 17 * 60 }), NOW);
    expect(r.status).toBe("pending");
    await platformDb().update(tenants).set({ requireManualApproval: false }).where(eq(tenants.id, F.tenantId));
  });

  it("cliente bloqueado não agenda online", async () => {
    const p = phone();
    await withTenant(F.tenantId, (tx) => tx.insert(customers).values({ tenantId: F.tenantId, name: "Bloq", phone: p, blocked: true }));
    await expect(createBooking(tenant, base({ minute: 17 * 60 + 30, phone: p }), NOW)).rejects.toMatchObject({ code: "customer_blocked" });
  });
});

describe("link do cliente", () => {
  it("remarca e cancela respeitando a antecedência", async () => {
    const r = await createBooking(tenant, base({ minute: 11 * 60 + 30, professionalId: pro2 }), NOW); // 11:30 com pro2
    const token = r.manageToken!;
    const found = await findByToken(tenant, token);
    expect(found?.id).toBe(r.appointmentId);

    const moved = await rescheduleAppointment(tenant, r.appointmentId, { date: MONDAY, minute: 9 * 60 + 30, professionalId: pro2 }, { origin: "customer" }, NOW);
    expect(moved.startsAt.toISOString()).toBe("2030-01-07T12:30:00.000Z");

    // Perto demais do horário: não deixa cancelar
    const late = new Date(moved.startsAt.getTime() - 30 * 60_000);
    await expect(cancelByToken(tenant, token, null, late)).rejects.toMatchObject({ code: "too_late_to_change" });

    await cancelByToken(tenant, token, "Imprevisto", NOW);
    const [row] = await withTenant(F.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.id, r.appointmentId)));
    expect(row.status).toBe("cancelled");
    expect(row.cancelReason).toBe("Imprevisto");
    await expect(cancelByToken(tenant, token, null, NOW)).rejects.toMatchObject({ code: "already_cancelled" });

    // O horário liberado volta a ficar disponível
    const again = await createBooking(tenant, base({ minute: 9 * 60 + 30, professionalId: pro2 }), NOW);
    expect(again.professionalName).toBe("Segunda Pessoa");
  });

  it("token inválido ou de outro negócio não encontra nada", async () => {
    const other = await createTenantFixture("tokother");
    const otherTenant = (await getTenantById(other.tenantId))!;
    const r = await createBooking(tenant, base({ minute: 13 * 60 }), NOW);
    expect(await findByToken(otherTenant, r.manageToken!)).toBeNull();
    expect(await findByToken(tenant, "curto")).toBeNull();
  });
});

describe("horários próprios do serviço", () => {
  it("o serviço só aparece e só agenda dentro das janelas dele", async () => {
    const G = await createTenantFixture("svchours");
    const t = (await getTenantById(G.tenantId))!;
    await withTenant(G.tenantId, (tx) => tx.update(services).set({ hours: [{ weekday: 1, start: 14 * 60, end: 16 * 60 }] }).where(eq(services.id, G.serviceId)));
    const r = await getAvailability(t, { serviceIds: [G.serviceId], date: MONDAY }, { now: NOW });
    expect(r.slots[0].minute).toBe(840);
    expect(r.slots.at(-1)!.minute).toBe(930);
    await expect(createBooking(t, { ...base(), serviceIds: [G.serviceId], minute: 10 * 60 }, NOW)).rejects.toMatchObject({ code: "slot_unavailable" });
    const ok = await createBooking(t, { ...base(), serviceIds: [G.serviceId], minute: 14 * 60 }, NOW);
    expect(ok.status).toBe("confirmed");
    const cal = await getCalendar(t, { from: MONDAY, days: 2, serviceIds: [G.serviceId] }, NOW);
    expect(cal.map((d) => d.status)).toEqual(["free", "closed"]);
    const day = await getServicesForDay(t, MONDAY, null, NOW);
    expect(day.find((s) => s.id === G.serviceId)?.available).toBe(true);
  });
});

describe("cadastro antes de agendar", () => {
  it("cria o cliente uma vez só e guarda o consentimento", async () => {
    const p = phone();
    expect(await registerCustomer(tenant, { name: "Cadastro Primeiro", phone: p, consent: true })).toEqual({ created: true });
    expect(await registerCustomer(tenant, { name: "Outro Nome", phone: p, consent: true })).toEqual({ created: false });
    const rows = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.phone, p)));
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Cadastro Primeiro");
    expect(rows[0].messagesConsent).toBe(true);
  });
});
