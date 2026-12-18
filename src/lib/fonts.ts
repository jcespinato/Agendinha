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
} as const;

export type FontKey = keyof typeof FONTS;
export const FONT_KEYS = Object.keys(FONTS) as FontKey[];

export function isFontKey(v: unknown): v is FontKey {
  return typeof v === "string" && v in FONTS;
}

export function fontFamily(key: string | null | undefined): string {
  return FONTS[isFontKey(key) ? key : "moderna"].family;
}
