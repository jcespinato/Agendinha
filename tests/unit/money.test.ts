import { describe, expect, it } from "vitest";
import { centsToInput, parseBRL } from "@/lib/money";

describe("parseBRL", () => {
  it.each([
    ["45", 4500],
    ["45,00", 4500],
    ["45,5", 4550],
    ["R$ 1.200,50", 120050],
    ["1.200", 120000],
    ["45.5", 4550],
    ["0", 0],
  ])("%s → %i centavos", (input, cents) => expect(parseBRL(input)).toBe(cents));
  it.each(["", "abc", "45,555", "-10", "1,2,3"])("recusa %s", (input) => expect(parseBRL(input)).toBeNull());
  it("formata para o campo", () => expect(centsToInput(4550)).toBe("45,50"));
});
