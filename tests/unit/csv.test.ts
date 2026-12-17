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

import { parseEvolutionWebhook } from "@/server/whatsapp/evolution";
describe("webhook do gateway", () => {
  it("traduz mensagem de texto, ignora as próprias e de grupo, e lê conexão", () => {
    const msg = (o: object) => ({ event: "messages.upsert", data: { key: { remoteJid: "5511988887777@s.whatsapp.net", fromMe: false, id: "A1" }, message: { conversation: "1" }, ...o } });
    expect(parseEvolutionWebhook(msg({}))).toEqual({ type: "message", fromE164: "+5511988887777", text: "1", providerMessageId: "A1" });
    expect(parseEvolutionWebhook(msg({ key: { remoteJid: "5511988887777@s.whatsapp.net", fromMe: true } }))).toEqual({ type: "ignored" });
    expect(parseEvolutionWebhook(msg({ key: { remoteJid: "123@g.us", fromMe: false } }))).toEqual({ type: "ignored" });
    expect(parseEvolutionWebhook({ event: "CONNECTION_UPDATE", data: { state: "open" } })).toEqual({ type: "state", state: "connected" });
  });
});
