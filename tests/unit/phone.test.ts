import { describe, expect, it } from "vitest";
import { formatPhone, normalizePhone, waLink } from "@/lib/phone";

describe("normalizePhone (E.164)", () => {
  it("normaliza formatos brasileiros comuns para o mesmo número", () => {
    const expected = "+5511987654321";
    for (const input of ["(11) 98765-4321", "11987654321", "11 9 8765 4321", "+55 11 98765-4321", "5511987654321", "+5511987654321"]) {
      expect(normalizePhone(input)).toBe(expected);
    }
  });
  it("aceita fixo", () => {
    expect(normalizePhone("(21) 3333-4444")).toBe("+552133334444");
  });
  it("rejeita números inválidos", () => {
    for (const input of ["", "123", "(11) 1234", "abc"]) expect(normalizePhone(input)).toBeNull();
  });
});

describe("formatação", () => {
  it("formata para exibição", () => {
    expect(formatPhone("+5511987654321")).toBe("(11) 98765-4321");
  });
  it("gera link wa.me sem +", () => {
    expect(waLink("+5511987654321", "Oi!")).toBe("https://wa.me/5511987654321?text=Oi!");
  });
});
