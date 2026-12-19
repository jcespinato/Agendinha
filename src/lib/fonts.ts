/**
 * Fontes dos títulos que o empreendedor pode escolher para a página do negócio.
 * Os arquivos vêm do @fontsource (sem depender de serviço externo) e o navegador só baixa a
 * fonte que a página usa. O texto corrido continua em Inter, para ficar fácil de ler.
 */
export const FONTS = {
  moderna: { label: "Moderna", family: '"Space Grotesk Variable", "Space Grotesk", ui-sans-serif, system-ui, sans-serif' },
  elegante: { label: "Elegante", family: '"Playfair Display Variable", "Playfair Display", Georgia, serif' },
  suave: { label: "Suave", family: '"Nunito Variable", "Nunito", ui-rounded, ui-sans-serif, system-ui, sans-serif' },
  forte: { label: "Forte", family: '"Montserrat Variable", "Montserrat", ui-sans-serif, system-ui, sans-serif' },
  delicada: { label: "Delicada", family: '"Dancing Script Variable", "Dancing Script", cursive' },
  classica: { label: "Clássica", family: '"Lora Variable", "Lora", Georgia, serif' },
  arredondada: { label: "Arredondada", family: '"Quicksand Variable", "Quicksand", ui-rounded, ui-sans-serif, sans-serif' },
  impacto: { label: "Impacto", family: '"Bebas Neue", Impact, "Arial Narrow", sans-serif' },
} as const;

export type FontKey = keyof typeof FONTS;
export const FONT_KEYS = Object.keys(FONTS) as FontKey[];

export function isFontKey(v: unknown): v is FontKey {
  return typeof v === "string" && v in FONTS;
}

export function fontFamily(key: string | null | undefined): string {
  return FONTS[isFontKey(key) ? key : "moderna"].family;
}

/** Fundos da página do negócio. "foto" usa a imagem enviada pelo empreendedor, com um véu por cima para o texto continuar legível. */
export const BACKGROUNDS = {
  liso: "Liso",
  grade: "Grade Mozza",
  pontos: "Pontinhos",
  degrade: "Degradê",
  foto: "Sua foto",
} as const;
export type BackgroundKey = keyof typeof BACKGROUNDS;
export const BACKGROUND_KEYS = Object.keys(BACKGROUNDS) as BackgroundKey[];
export function isBackgroundKey(v: unknown): v is BackgroundKey {
  return typeof v === "string" && v in BACKGROUNDS;
}

/** Classe e estilo do fundo escolhido, para a página pública e a prévia. */
export function backgroundProps(bg: string | null | undefined, url: string | null | undefined): { className: string; style: Record<string, string> } {
  const key = isBackgroundKey(bg) ? bg : "liso";
  if (key === "foto") return url ? { className: "pbg-foto", style: { "--bg-url": `url("${url}")` } } : { className: "", style: {} };
  return { className: key === "liso" ? "" : `pbg-${key}`, style: {} };
}

/** Temas prontos: um toque aplica cor, fonte e fundo juntos (depois dá para ajustar cada um). */
export const THEMES = [
  { key: "mozza", label: "Mozza", color: "#2f80ff", font: "moderna", background: "grade" },
  { key: "noite", label: "Noite", color: "#14151c", font: "elegante", background: "liso" },
  { key: "rose", label: "Rosé", color: "#c2185b", font: "delicada", background: "degrade" },
  { key: "natural", label: "Natural", color: "#2e7d32", font: "arredondada", background: "pontos" },
  { key: "terracota", label: "Terracota", color: "#b4693e", font: "classica", background: "degrade" },
  { key: "barbearia", label: "Barbearia", color: "#d4a017", font: "impacto", background: "grade" },
] as const satisfies readonly { key: string; label: string; color: string; font: FontKey; background: BackgroundKey }[];
