import { describe, expect, it } from "vitest";
import { formatDuration, formatInZone, formatMoney, localDateKey, zonedDateTimeToUtc } from "@/lib/time";

describe("datas em UTC exibidas no fuso do negócio (RNF-09)", () => {
  it("converte hora local de São Paulo (UTC-3) para UTC", () => {
    const d = zonedDateTimeToUtc("2026-12-22", 14 * 60, "America/Sao_Paulo");
    expect(d.toISOString()).toBe("2026-12-22T17:00:00.000Z");
    expect(formatInZone(d, "HH:mm", "America/Sao_Paulo")).toBe("14:00");
  });
  it("respeita horário de verão em fusos que têm (America/New_York)", () => {
    // Inverno: UTC-5; verão: UTC-4
    expect(zonedDateTimeToUtc("2026-01-15", 9 * 60, "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-07-15", 9 * 60, "America/New_York").toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });
  it("data local da meia-noite UTC continua sendo o dia anterior em São Paulo", () => {
    expect(localDateKey(new Date("2026-12-18T02:00:00Z"), "America/Sao_Paulo")).toBe("2026-12-17");
  });
  it("Manaus (UTC-4) e Fernando de Noronha (UTC-2)", () => {
    expect(zonedDateTimeToUtc("2026-12-22", 9 * 60, "America/Manaus").toISOString()).toBe("2026-12-22T13:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-12-22", 9 * 60, "America/Noronha").toISOString()).toBe("2026-12-22T11:00:00.000Z");
  });
});

describe("formatos", () => {
  it("duração como no SDD (1h, 1h30min, 3h)", () => {
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(90)).toBe("1h30min");
    expect(formatDuration(180)).toBe("3h");
    expect(formatDuration(45)).toBe("45min");
  });
  it("dinheiro em centavos", () => {
    expect(formatMoney(5990).replace(/\s/g, " ")).toBe("R$ 59,90");
  });
});
