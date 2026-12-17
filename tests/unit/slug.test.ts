import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, slugify, validateSlug } from "@/lib/slug";

describe("validateSlug", () => {
  it("aceita slugs válidos", () => {
    for (const s of ["barbeariajoao", "luciaranails", "abc", "studio-24h", "a".repeat(30)]) {
      expect(validateSlug(s)).toBeNull();
    }
  });
  it("rejeita tamanho fora de 3–30", () => {
    expect(validateSlug("ab")).toBe("too_short");
    expect(validateSlug("a".repeat(31))).toBe("too_long");
  });
  it("rejeita maiúsculas, acentos, espaços e símbolos", () => {
    for (const s of ["Barbearia", "joão", "meu salao", "a_b", "a.b"]) expect(validateSlug(s)).toBe("invalid_chars");
  });
  it("rejeita hífen na ponta ou duplo", () => {
    expect(validateSlug("-abc")).toBe("edge_hyphen");
    expect(validateSlug("abc-")).toBe("edge_hyphen");
    expect(validateSlug("ab--c")).toBe("double_hyphen");
  });
  it("rejeita todos os reservados do SDD §7.2", () => {
    for (const s of ["app", "admin", "api", "login", "cadastro", "planos", "termos", "privacidade", "suporte", "static", "www"]) {
      expect(RESERVED_SLUGS.has(s)).toBe(true);
      expect(validateSlug(s)).toBe("reserved");
    }
    expect(RESERVED_SLUGS.has("_next")).toBe(true);
    expect(validateSlug("mcp")).toBe("reserved");
    // páginas legais da plataforma
    expect(validateSlug("cookies")).toBe("reserved");
  });
});

describe("slugify", () => {
  it("remove acentos, espaços e símbolos", () => {
    expect(slugify("Barbearia do João")).toBe("barbearia-do-joao");
    expect(slugify("  Lúcia Ra Nails!! ")).toBe("lucia-ra-nails");
    expect(slugify("Studio & Co.")).toBe("studio-co");
  });
  it("corta em 30 caracteres sem terminar em hífen", () => {
    const s = slugify("Estúdio de Beleza e Estética Avançada da Maria");
    expect(s.length).toBeLessThanOrEqual(30);
    expect(s.endsWith("-")).toBe(false);
  });
});
