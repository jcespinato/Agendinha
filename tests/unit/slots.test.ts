import { describe, expect, it } from "vitest";
import { combineServices, dateRange, dayStatus, freeSlots, restrictIntervals, weekdayOf, type ProfessionalDay } from "@/lib/slots";
import { zonedDateTimeToUtc } from "@/lib/time";

const TZ = "America/Sao_Paulo";
const DAY = "2027-03-10"; // quarta-feira
const at = (min: number, date = DAY) => zonedDateTimeToUtc(date, min, TZ);
const h = (x: number) => x * 60;

const base = {
  durationMinutes: 60,
  bufferMinutes: 0,
  stepMinutes: 15,
  now: at(0, "2027-03-01"),
  minAdvanceMinutes: 60,
  maxAdvanceDays: 60,
  tz: TZ,
};
const pro = (over: Partial<ProfessionalDay> = {}): ProfessionalDay => ({
  id: "p1",
  intervals: [
    { start: h(9), end: h(12) },
    { start: h(13), end: h(18) },
  ],
  busy: [],
  ...over,
});
const minutes = (slots: { minute: number }[]) => slots.map((s) => s.minute);

describe("freeSlots", () => {
  it("respeita jornada, pausa de almoço e passo de 15 min", () => {
    const m = minutes(freeSlots(DAY, [pro()], base));
    expect(m[0]).toBe(h(9));
    expect(m).toContain(h(11)); // 11:00–12:00 cabe
    expect(m).not.toContain(h(11) + 15); // 11:15–12:15 invade o almoço
    expect(m).not.toContain(h(12));
    expect(m).toContain(h(13));
    expect(m.at(-1)).toBe(h(17));
    expect(m).toHaveLength(9 + 17); // 9:00..11:00 (9) + 13:00..17:00 (17)
  });

  it("não oferece horário que se sobrepõe a outro atendimento", () => {
    const busy = [{ start: at(h(10)), end: at(h(11)) }];
    const m = minutes(freeSlots(DAY, [pro({ busy })], base));
    expect(m).toContain(h(9));
    expect(m).not.toContain(h(9) + 15);
    expect(m).not.toContain(h(10) + 45);
    expect(m).toContain(h(11));
  });

  it("buffer pode passar do expediente, mas não encostar no próximo atendimento", () => {
    const rules = { ...base, bufferMinutes: 15 };
    expect(minutes(freeSlots(DAY, [pro()], rules))).toContain(h(17)); // 17:00–18:00 + buffer até 18:15
    const busy = [{ start: at(h(10)), end: at(h(11)) }];
    const m = minutes(freeSlots(DAY, [pro({ busy })], rules));
    expect(m).not.toContain(h(9)); // 9:00–10:00 + 15 min encosta às 10:00
    expect(m).toContain(h(11));
  });

  it("bloqueios e folgas funcionam como períodos ocupados", () => {
    const busy = [{ start: at(0), end: at(h(24)) }];
    expect(freeSlots(DAY, [pro({ busy })], base)).toEqual([]);
  });

  it("soma a duração de vários serviços", () => {
    const combo = combineServices([
      { durationMinutes: 60, priceCents: 3500, bufferMinutes: 0 },
      { durationMinutes: 60, priceCents: 3500, bufferMinutes: 10 },
    ]);
    expect(combo).toEqual({ durationMinutes: 120, priceCents: 7000, bufferMinutes: 10 });
    const m = minutes(freeSlots(DAY, [pro()], { ...base, ...combo }));
    expect(m).not.toContain(h(10) + 15);
    expect(m).toContain(h(10)); // 10:00–12:00 cabe
    expect(m.at(-1)).toBe(h(16));
  });

  it("respeita antecedência mínima e janela máxima", () => {
    const now = at(h(10), DAY);
    const m = minutes(freeSlots(DAY, [pro()], { ...base, now }));
    expect(m[0]).toBe(h(11)); // 10:00 + 60 min
    expect(freeSlots("2027-05-30", [pro()], { ...base, now: at(0, "2027-03-01") })).toEqual([]);
  });

  it("junta profissionais no mesmo horário (\"qualquer profissional\")", () => {
    const busy = [{ start: at(h(9)), end: at(h(10)) }];
    const slots = freeSlots(DAY, [pro({ busy }), pro({ id: "p2" })], base);
    expect(slots.find((s) => s.minute === h(9))?.professionalIds).toEqual(["p2"]);
    expect(slots.find((s) => s.minute === h(10))?.professionalIds).toEqual(["p1", "p2"]);
  });

  it("grava em UTC: 9:00 em São Paulo é 12:00Z", () => {
    expect(freeSlots(DAY, [pro()], base)[0].startsAt.toISOString()).toBe("2027-03-10T12:00:00.000Z");
  });

  it("respeita horário de verão de outro fuso (Nova York, 14/03/2027)", () => {
    const rules = { ...base, tz: "America/New_York", now: new Date("2027-03-01T00:00:00Z") };
    const before = freeSlots("2027-03-13", [pro()], rules)[0].startsAt.toISOString();
    const after = freeSlots("2027-03-15", [pro()], rules)[0].startsAt.toISOString();
    expect(before).toBe("2027-03-13T14:00:00.000Z"); // EST
    expect(after).toBe("2027-03-15T13:00:00.000Z"); // EDT
  });

  it("é rápido: 60 dias × 5 profissionais em menos de 200 ms", () => {
    const pros = Array.from({ length: 5 }, (_, i) =>
      pro({ id: `p${i}`, busy: Array.from({ length: 6 }, (_, j) => ({ start: at(h(9 + j)), end: at(h(9 + j) + 30) })) }),
    );
    // Tempo de CPU, não de relógio: a máquina do CI divide a CPU com os outros testes. Melhor de 5,
    // porque a primeira volta inclui o aquecimento do JIT.
    const times = Array.from({ length: 5 }, () => {
      const start = process.cpuUsage();
      for (const d of dateRange(DAY, 60)) freeSlots(d, pros, base);
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1000;
    });
    expect(Math.min(...times)).toBeLessThan(200);
  });
});

describe("dayStatus", () => {
  const rules = { stepMinutes: 15, now: at(0, "2027-03-01"), minAdvanceMinutes: 0, maxAdvanceDays: 60, tz: TZ };
  const short = { durationMinutes: 30, bufferMinutes: 0 };
  const long = { durationMinutes: 120, bufferMinutes: 0 };
  it("sem expediente", () => expect(dayStatus(DAY, [pro({ intervals: [] })], rules, short, long)).toBe("closed"));
  it("livre", () => expect(dayStatus(DAY, [pro()], rules, short, long)).toBe("free"));
  it("só curtos e cheio", () => {
    const busy = [
      { start: at(h(9)), end: at(h(11) + 30) },
      { start: at(h(13)), end: at(h(14) + 30) },
      { start: at(h(15)), end: at(h(16) + 30) },
      { start: at(h(17)), end: at(h(18)) },
    ];
    expect(dayStatus(DAY, [pro({ busy })], rules, short, long)).toBe("short_only");
    expect(dayStatus(DAY, [pro({ busy: [{ start: at(0), end: at(h(24)) }] })], rules, short, long)).toBe("full");
  });
});

describe("datas", () => {
  it("dia da semana e intervalo de datas", () => {
    expect(weekdayOf(DAY)).toBe(3);
    expect(dateRange("2027-02-27", 3)).toEqual(["2027-02-27", "2027-02-28", "2027-03-01"]);
  });
});

describe("horários próprios do serviço", () => {
  const jornada = [{ start: 480, end: 720 }, { start: 780, end: 1080 }];
  it("sem janelas não muda a jornada", () => {
    expect(restrictIntervals(jornada, [null, []], 2)).toEqual(jornada);
  });
  it("corta a jornada pela janela do dia e some nos dias sem janela", () => {
    const w = [{ weekday: 2, start: 600, end: 840 }];
    expect(restrictIntervals(jornada, [w], 2)).toEqual([{ start: 600, end: 720 }, { start: 780, end: 840 }]);
    expect(restrictIntervals(jornada, [w], 3)).toEqual([]);
  });
  it("vários serviços: vale a interseção", () => {
    const a = [{ weekday: 1, start: 480, end: 1080 }];
    const b = [{ weekday: 1, start: 900, end: 1200 }];
    expect(restrictIntervals(jornada, [a, b], 1)).toEqual([{ start: 900, end: 1080 }]);
  });
});
