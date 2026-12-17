import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db/client";
import { appointments, professionals } from "@/db/schema";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/** Sem conflito de horário garantido no banco (SDD §7.6): restrição de exclusão. */
let A: TenantFixture;
let secondProId: string;

const at = (iso: string) => new Date(iso);

function book(professionalId: string, start: string, minutes: number, bufferMin = 0) {
  const startsAt = at(start);
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
  return withTenant(A.tenantId, (tx) =>
    tx
      .insert(appointments)
      .values({
        tenantId: A.tenantId,
        customerId: A.customerId,
        professionalId,
        startsAt,
        endsAt,
        blockEndsAt: new Date(endsAt.getTime() + bufferMin * 60_000),
      })
      .returning({ id: appointments.id }),
  );
}

function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } };
  return e.cause?.code ?? e.code;
}

beforeAll(async () => {
  A = await createTenantFixture("overlap");
  const [p] = await withTenant(A.tenantId, (tx) =>
    tx.insert(professionals).values({ tenantId: A.tenantId, name: "Segundo" }).returning(),
  );
  secondProId = p.id;
});

describe("restrição de exclusão por profissional + intervalo", () => {
  it("recusa sobreposição para o mesmo profissional", async () => {
    await book(A.professionalId, "2032-03-01T13:00:00Z", 60);
    const err = await book(A.professionalId, "2032-03-01T13:30:00Z", 30).catch((e) => e);
    expect(pgCode(err)).toBe("23P01"); // exclusion_violation
  });

  it("aceita horários encostados (fim de um = início do outro)", async () => {
    await expect(book(A.professionalId, "2032-03-01T14:00:00Z", 30)).resolves.toHaveLength(1);
  });

  it("aceita o mesmo horário para outro profissional", async () => {
    await expect(book(secondProId, "2032-03-01T13:00:00Z", 60)).resolves.toHaveLength(1);
  });

  it("o buffer (intervalo após o serviço) também bloqueia", async () => {
    await book(A.professionalId, "2032-03-02T13:00:00Z", 60, 15);
    const err = await book(A.professionalId, "2032-03-02T14:05:00Z", 30).catch((e) => e);
    expect(pgCode(err)).toBe("23P01");
    await expect(book(A.professionalId, "2032-03-02T14:15:00Z", 30)).resolves.toHaveLength(1);
  });

  it("agendamento cancelado libera o horário", async () => {
    const [first] = await book(A.professionalId, "2032-03-03T13:00:00Z", 60);
    await withTenant(A.tenantId, (tx) =>
      tx.update(appointments).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(appointments.id, first.id)),
    );
    await expect(book(A.professionalId, "2032-03-03T13:00:00Z", 60)).resolves.toHaveLength(1);
  });

  it("concorrência: 10 tentativas simultâneas no mesmo horário → só 1 confirma", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => book(A.professionalId, "2032-03-04T15:00:00Z", 30)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(9);
    for (const f of failed) expect(pgCode(f.reason)).toBe("23P01");
  });
});
