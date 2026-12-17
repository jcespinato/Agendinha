/** Regras de slug (SDD §7.2): 3 a 30 caracteres, minúsculas, números e hífen, único na plataforma. */

export const RESERVED_SLUGS = new Set([
  "app",
  "admin",
  "api",
  "login",
  "logout",
  "cadastro",
  "planos",
  "termos",
  "privacidade",
  "cookies",
  "suporte",
  "static",
  "_next",
  "www",
  // Rotas técnicas usadas pela plataforma (ver docs/DECISOES.md D-08)
  "mcp",
  "oauth",
  ".well-known",
  "manifest",
  "sw",
  "favicon",
  "robots",
  "sitemap",
  "sobre",
  "como-funciona",
]);

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;

export type SlugProblem = "too_short" | "too_long" | "invalid_chars" | "edge_hyphen" | "double_hyphen" | "reserved";

export function validateSlug(slug: string): SlugProblem | null {
  if (slug.length < 3) return "too_short";
  if (slug.length > 30) return "too_long";
  if (!/^[a-z0-9-]+$/.test(slug)) return "invalid_chars";
  if (slug.startsWith("-") || slug.endsWith("-")) return "edge_hyphen";
  if (slug.includes("--")) return "double_hyphen";
  if (RESERVED_SLUGS.has(slug)) return "reserved";
  return null;
}

/** Sugere um slug a partir do nome do negócio: "Barbearia do João" → "barbeariadojoao". */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 30)
    .replace(/-+$/g, "");
}
