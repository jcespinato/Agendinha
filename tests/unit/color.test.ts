import { describe, expect, it } from "vitest";
import { accentVars, contrast, THEME } from "@/lib/color";

describe("cores acessíveis (RNF-08)", () => {
  const cores = ["#2f80ff", "#B4693E", "#1F4E5F", "#ffd400", "#00ff88", "#ffffff", "#000000", "#e91e63"];
  it.each(cores)("%s gera variantes com contraste ≥ 4,5:1", (hex) => {
    const v = accentVars(hex);
    expect(contrast(v.fill, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v.inkLight, THEME.light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v.inkDark, THEME.dark.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it("não mexe numa cor que já passa", () => {
    expect(accentVars("#1F4E5F").fill).toBe("#1f4e5f");
  });
  it("cor inválida cai no azul padrão", () => {
    expect(accentVars("xyz").brand).toBe("#2f80ff");
  });
});
