import { describe, expect, it } from "vitest";
import { parseCustomersCsv } from "@/server/repo/customers";

describe("importar clientes (CSV)", () => {
  it("aceita ponto e vírgula, aspas, BOM e cabeçalho com acento", () => {
    const rows = parseCustomersCsv('\uFEFFNome;Telefone;E-mail;Aniversário\r\n"Silva; Ana";(11) 98888-1111;ana@x.com;05/03/1990\r\nBeto;11977776666;;\r\n');
    expect(rows).toEqual([
      { name: "Silva; Ana", phone: "(11) 98888-1111", email: "ana@x.com", birth: "05/03/1990" },
      { name: "Beto", phone: "11977776666", email: null, birth: null },
    ]);
  });
  it("aceita vírgula e colunas em outra ordem", () => {
    expect(parseCustomersCsv("whatsapp,nome\n11911112222,Carla\n")).toEqual([{ name: "Carla", phone: "11911112222", email: null, birth: null }]);
  });
  it("arquivo sem linhas devolve vazio", () => expect(parseCustomersCsv("")).toEqual([]));
});
