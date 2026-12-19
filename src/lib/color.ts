import { backgroundProps, fontFamily } from "./fonts";

/**
 * Cores acessíveis (RNF-08, WCAG 2.1 AA). A cor de destaque escolhida por cada negócio
 * pode ser clara ou escura demais; aqui derivamos variantes que sempre passam em 4,5:1.
 */

type RGB = [number, number, number];

export function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}

export function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
}

export function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(parseHex(a)!);
  const lb = luminance(parseHex(b)!);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mistura `hex` com `target` em passos até atingir `ratio` contra `against`. */
function adjust(hex: string, target: RGB, against: string, ratio: number): string {
  const base = parseHex(hex)!;
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const c = toHex(base.map((v, i) => v + (target[i] - v) * t) as RGB);
    if (contrast(c, against) >= ratio) return c;
  }
  return toHex(target);
}

export const THEME = {
  light: { bg: "#f5f6fa", surface: "#ffffff" },
  dark: { bg: "#14151c", surface: "#1c1d26" },
};

export type AccentVars = {
  /** Cor original (detalhes grandes/decorativos). */
  brand: string;
  /** Fundo de botões com texto branco (≥ 4,5:1). */
  fill: string;
  /** Cor de texto/link sobre o fundo claro e sobre o escuro (≥ 4,5:1). */
  inkLight: string;
  inkDark: string;
};

export function accentVars(hex: string): AccentVars {
  const brand = parseHex(hex) ? toHex(parseHex(hex)!) : "#2f80ff";
  return {
    brand,
    fill: adjust(brand, [0, 0, 0], "#ffffff", 4.5),
    inkLight: adjust(brand, [0, 0, 0], THEME.light.surface, 4.5),
    inkDark: adjust(brand, [255, 255, 255], THEME.dark.surface, 4.5),
  };
}

/** Variáveis CSS para aplicar a cor de um negócio num elemento (style=). */
/** Cor e fonte do negócio para o contêiner da página pública (e da prévia no painel). */
export function brandStyle(b: { primaryColor: string; font?: string | null }): Record<string, string> {
  return { ...accentStyle(b.primaryColor), "--font-brand": fontFamily(b.font) };
}

export function accentStyle(hex: string): Record<string, string> {
  const v = accentVars(hex);
  return {
    "--brand": v.brand,
    "--accent-fill": v.fill,
    "--accent-ink-light": v.inkLight,
    "--accent-ink-dark": v.inkDark,
  };
}

type PageLook = { primaryColor: string; font?: string | null; background?: string | null; backgroundUrl?: string | null };

/** Estilo da página do negócio: cor, fonte e (se for foto) a imagem de fundo. */
export function pageStyle(b: PageLook) {
  return { ...brandStyle(b), ...backgroundProps(b.background, b.backgroundUrl).style };
}

/** Classe do fundo escolhido (grade, pontos, degradê ou foto). */
export function pageBackground(b: PageLook): string {
  return backgroundProps(b.background, b.backgroundUrl).className;
}
