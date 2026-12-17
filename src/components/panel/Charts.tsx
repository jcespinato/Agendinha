import { formatMoney } from "@/lib/time";

/**
 * Gráficos simples em SVG, sem biblioteca: uma série por gráfico (sem legenda), linhas de grade
 * discretas, rótulo só nos pontos que importam e dica nativa (<title>) em cada marca. A tabela
 * com os mesmos números fica em <details> logo abaixo (acessibilidade).
 */

export function LineChart({ data, label }: { data: { date: string; cents: number }[]; label: string }) {
  const W = 640;
  const H = 180;
  const P = { l: 8, r: 8, t: 16, b: 22 };
  const max = Math.max(1, ...data.map((d) => d.cents));
  const x = (i: number) => P.l + (data.length <= 1 ? 0 : (i * (W - P.l - P.r)) / (data.length - 1));
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / max);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.cents).toFixed(1)}`).join("");
  const peak = data.reduce((b, d, i) => (d.cents > data[b].cents ? i : b), 0);
  const step = Math.max(1, Math.ceil(data.length / 6));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      {[0.5, 1].map((f) => (
        <line key={f} x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} className="stroke-line" strokeWidth={1} />
      ))}
      <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} className="stroke-muted" strokeWidth={1} />
      <path d={`${path}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} className="fill-accent" opacity={0.12} />
      <path d={path} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" />
      {data.map((d, i) => (
        <g key={d.date}>
          <rect x={x(i) - 6} y={P.t} width={12} height={H - P.t - P.b} fill="transparent">
            <title>{`${d.date.slice(8, 10)}/${d.date.slice(5, 7)}: ${formatMoney(d.cents)}`}</title>
          </rect>
          {i % step === 0 ? (
            <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[11px]">
              {`${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`}
            </text>
          ) : null}
        </g>
      ))}
      {data[peak]?.cents ? (
        <>
          <circle cx={x(peak)} cy={y(data[peak].cents)} r={4} className="fill-accent stroke-surface" strokeWidth={2} />
          <text x={Math.min(Math.max(x(peak), 40), W - 40)} y={y(data[peak].cents) - 8} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
            {formatMoney(data[peak].cents)}
          </text>
        </>
      ) : null}
    </svg>
  );
}

export function Heatmap({ grid, days, label }: { grid: number[][]; days: string[]; label: string }) {
  const hours = Array.from({ length: 24 }, (_, h) => h).filter((h) => grid.some((row) => row[h] > 0));
  const hs = hours.length ? Array.from({ length: hours[hours.length - 1] - hours[0] + 1 }, (_, i) => hours[0] + i) : [];
  const max = Math.max(1, ...grid.flat());
  if (!hs.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[11px]" aria-label={label}>
        <thead>
          <tr>
            <th />
            {hs.map((h) => (
              <th key={h} className="px-0.5 font-normal text-muted">
                {h}h
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, d) => (
            <tr key={d}>
              <th className="pr-1 text-left font-normal text-muted">{days[d]}</th>
              {hs.map((h) => (
                <td key={h} title={`${days[d]} ${h}h: ${row[h]}`} className="size-6 rounded bg-accent" style={{ opacity: row[h] ? 0.15 + (0.85 * row[h]) / max : 0.04 }}>
                  <span className="sr-only">{row[h]}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Bars({ rows, label }: { rows: { name: string; value: number; text: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2" aria-label={label}>
      {rows.map((r) => (
        <li key={r.name} className="text-sm" title={`${r.name}: ${r.text}`}>
          <div className="flex justify-between gap-2">
            <span className="truncate">{r.name}</span>
            <span className="text-muted">{r.text}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-line/60">
            <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(2, (100 * r.value) / max)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
