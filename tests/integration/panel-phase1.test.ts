import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/client";
import { appointments, customers } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { createBooking, getAvailability } from "@/server/booking";
import { exportCustomersCsv, importCustomers, listCustomersWithStats, parseCustomersCsv } from "@/server/repo/customers";
import { TeamError, listTeam, saveProfessional, validateHours } from "@/server/team";
import { getTenantById } from "@/server/tenants";
import { createTenantFixture, type TenantFixture } from "./fixtures";

let F: TenantFixture;
const NOW = new Date("2030-01-01T12:00:00Z");

beforeAll(async () => {
  F = await createTenantFixture("p1");
});

describe("equipe", () => {
  it("salva jornada com pausa e serviços; o motor passa a usar", async () => {
    const id = await saveProfessional(
      F.tenantId,
      {
        name: "Nova",
        active: true,
        commissionBps: 4000,
        serviceIds: [F.serviceId],
        hours: [{ weekday: 2, intervals: [{ start: 600, end: 720 }, { start: 840, end: 900 }] }],
      },
      F.userId,
    );
    const team = await listTeam(F.tenantId);
    const nova = team.find((p) => p.id === id)!;
    expect(nova.hours[2].intervals).toEqual([{ start: 600, end: 720 }, { start: 840, end: 900 }]);
    expect(nova.commissionBps).toBe(4000);
    const tenant = (await getTenantById(F.tenantId))!;
    const r = await getAvailability(tenant, { serviceIds: [F.serviceId], professionalId: id, date: "2030-01-08" }, { now: NOW });
    expect(r.slots.map((s) => s.minute)).toEqual([600, 615, 630, 645, 660, 675, 690, 840, 855, 870]);
  });
  it("foto do profissional: grava na criação e mantém ao salvar sem arquivo", async () => {
    const buf = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#7a4b9c" } }).jpeg().toBuffer();
    const base = { name: "Com foto", active: true, commissionBps: 0, serviceIds: [F.serviceId], hours: [] };
    const id = await saveProfessional(F.tenantId, { ...base, photo: new File([new Uint8Array(buf)], "p.jpg", { type: "image/jpeg" }) }, F.userId);
    const url = (await listTeam(F.tenantId)).find((p) => p.id === id)!.photoUrl;
    expect(url).toMatch(new RegExp(`^/api/v1/media/${F.tenantId}/`));
    await saveProfessional(F.tenantId, { ...base, id, name: "Com foto 2", photo: null }, F.userId);
    expect((await listTeam(F.tenantId)).find((p) => p.id === id)!.photoUrl).toBe(url);
  });
  it("recusa períodos sobrepostos ou invertidos", () => {
    expect(() => validateHours([{ weekday: 1, intervals: [{ start: 600, end: 700 }, { start: 650, end: 800 }] }])).toThrow(TeamError);
    expect(() => validateHours([{ weekday: 1, intervals: [{ start: 700, end: 600 }] }])).toThrow(TeamError);
  });
});

describe("clientes", () => {
  it("3 faltas marcam atenção; importar pula telefones repetidos; exportar protege contra fórmulas", async () => {
    const tenant = (await getTenantById(F.tenantId))!;
    const ids: string[] = [];
    for (const minute of [540, 600, 660]) {
      const r = await createBooking(tenant, { serviceIds: [F.serviceId], date: "2030-01-07", minute, name: "Faltoso", phone: "+5511966660000", consent: true }, NOW);
      ids.push(r.appointmentId);
    }
    await withTenant(F.tenantId, async (tx) => {
      for (const id of ids) await tx.update(appointments).set({ status: "no_show" }).where(eq(appointments.id, id));
    });
    const list = await listCustomersWithStats(F.tenantId);
    expect(list.find((c) => c.phone === "+5511966660000")).toMatchObject({ noShows: 3, attention: true });

    const rows = parseCustomersCsv("nome;whatsapp\n=HYPERLINK(1);11955554444\nRepetido;+55 11 96666-0000\nSem fone;\n");
    const r = await importCustomers(F.tenantId, rows, F.userId, normalizePhone);
    expect(r).toEqual({ created: 1, skipped: 1, invalid: [4] });
    const [imported] = await withTenant(F.tenantId, (tx) => tx.select().from(customers).where(eq(customers.phone, "+5511955554444")));
    expect(imported.source).toBe("import");
    const csv = await exportCustomersCsv(F.tenantId);
    expect(csv).toContain("'=HYPERLINK(1)");
  });
});
