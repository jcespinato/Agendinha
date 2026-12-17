import { describe, expect, it } from "vitest";
import { daysLabel, hoursLabel, weekLines } from "@/lib/hours-summary";

const iv = (a: number, b: number) => ({ start: a * 60, end: b * 60 });
const week = (open: number[], ivs = [iv(8, 12), iv(13, 18)]) =>
  Array.from({ length: 7 }, (_, wd) => ({ weekday: wd, intervals: open.includes(wd) ? ivs : [] }));

describe("resumo de horário da página pública", () => {
  it("segunda a sábado com almoço", () => {
    const days = week([1, 2, 3, 4, 5, 6]);
    expect(daysLabel(days)).toBe("Segunda a Sábado");
    expect(hoursLabel(days)).toBe("08:00–12:00 e 13:00–18:00");
  });
  it("dias salteados viram lista curta", () => {
    expect(daysLabel(week([1, 3, 5]))).toBe("Seg, Qua, Sex");
  });
  it("todos os dias e um dia só", () => {
    expect(daysLabel(week([0, 1, 2, 3, 4, 5, 6]))).toBe("Todos os dias");
    expect(daysLabel(week([6]))).toBe("Sábado");
  });
  it("usa o horário mais comum e devolve nulo sem jornada", () => {
    const days = week([1, 2, 3, 4, 5, 6]);
    days[6] = { weekday: 6, intervals: [iv(8, 12)] };
    expect(hoursLabel(days)).toBe("08:00–12:00 e 13:00–18:00");
    expect(hoursLabel(week([]))).toBeNull();
    expect(daysLabel(week([]))).toBeNull();
  });
  it("semana do profissional junta dias com o mesmo horário", () => {
    const days = week([1, 2, 3, 4, 5]);
    days[6] = { weekday: 6, intervals: [iv(8, 13)] };
    expect(weekLines(days)).toEqual(["Seg a Sex · 08:00–12:00 e 13:00–18:00", "Sáb · 08:00–13:00"]);
    expect(weekLines(week([2, 4], [iv(9, 17)]))).toEqual(["Ter, Qui · 09:00–17:00"]);
    expect(weekLines(week([]))).toEqual([]);
  });
});
