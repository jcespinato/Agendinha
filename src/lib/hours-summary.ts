/**
 * Resumo do horário para o topo da página pública: "08:00–12:00 e 13:00–18:00" e
 * "Segunda a Sábado". Função pura (testada em tests/unit/hours-summary.test.ts).
 */
type Day = { weekday: number; intervals: { start: number; end: number }[] };

const LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const label = (ivs: Day["intervals"]) => ivs.map((i) => `${hhmm(i.start)}–${hhmm(i.end)}`).join(" e ");

/** O horário mais comum entre os dias abertos. Nulo se o negócio não tem jornada. */
export function hoursLabel(days: Day[]): string | null {
  const counts = new Map<string, number>();
  for (const d of days) if (d.intervals.length) counts.set(label(d.intervals), (counts.get(label(d.intervals)) ?? 0) + 1);
  if (!counts.size) return null;
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Dias de atendimento: faixa contínua de segunda a sábado vira "Segunda a Sábado". */
export function daysLabel(days: Day[]): string | null {
  // Semana começando na segunda (domingo por último).
  const order = [1, 2, 3, 4, 5, 6, 0];
  const open = order.filter((wd) => days.find((d) => d.weekday === wd)?.intervals.length);
  if (!open.length) return null;
  if (open.length === 7) return "Todos os dias";
  if (open.length === 1) return LONG[open[0]];
  const idx = open.map((wd) => order.indexOf(wd));
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (contiguous) return `${LONG[open[0]]} a ${LONG[open[open.length - 1]]}`;
  return open.map((wd) => SHORT[wd]).join(", ");
}

/**
 * Semana de um profissional em linhas curtas, juntando dias com o mesmo horário:
 * ["Seg a Sex · 08:00–12:00 e 13:00–18:00", "Sáb · 08:00–13:00"].
 */
export function weekLines(days: Day[]): string[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const groups: { label: string; wds: number[] }[] = [];
  for (const wd of order) {
    const ivs = days.find((d) => d.weekday === wd)?.intervals ?? [];
    if (!ivs.length) continue;
    const l = label(ivs);
    const g = groups.find((x) => x.label === l);
    if (g) g.wds.push(wd);
    else groups.push({ label: l, wds: [wd] });
  }
  return groups.map((g) => {
    const idx = g.wds.map((wd) => order.indexOf(wd));
    const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
    const daysText = g.wds.length === 1 ? SHORT[g.wds[0]] : contiguous && g.wds.length > 2 ? `${SHORT[g.wds[0]]} a ${SHORT[g.wds[g.wds.length - 1]]}` : g.wds.map((wd) => SHORT[wd]).join(", ");
    return `${daysText} · ${g.label}`;
  });
}
