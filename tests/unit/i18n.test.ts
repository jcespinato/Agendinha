import { describe, expect, it } from "vitest";
import { t } from "@/i18n";

describe("i18n", () => {
  it("busca textos por caminho e troca variáveis", () => {
    expect(t("public.footerCtaLink")).toBe("Crie a sua");
    expect(t("public.step", { n: 1, total: 4, nome: "Data" })).toBe("Passo 1 de 4 · Data");
  });
});
