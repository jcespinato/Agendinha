import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AUTOMATIONS } from "@/server/messaging";
import { brMobile, parseMetaInbound, validMetaSignature } from "@/server/whatsapp/cloud";
import { TEMPLATES, cleanParam, renderTemplate, templateFor } from "@/server/whatsapp/templates";

describe("modelos do WhatsApp oficial", () => {
  it("toda automação tem modelo, e o envio em massa também", () => {
    for (const kind of Object.keys(AUTOMATIONS)) expect(TEMPLATES[kind], kind).toBeDefined();
    expect(TEMPLATES.manual).toBeDefined();
  });
  it("seguem as regras da Meta: nome válido, sem variável no começo ou no fim, exemplo para cada variável", () => {
    const names = new Set<string>();
    for (const t of Object.values(TEMPLATES)) {
      expect(t.name).toMatch(/^[a-z0-9_]{1,512}$/);
      expect(names.has(t.name)).toBe(false);
      names.add(t.name);
      expect(t.body.trim()).not.toMatch(/^\{\{/);
      expect(t.body.trim()).not.toMatch(/\}\}$/);
      expect(t.body.length).toBeLessThanOrEqual(1024);
      for (const v of t.body.matchAll(/\{\{(\w+)\}\}/g)) expect(t.examples[v[1]], `${t.name}.${v[1]}`).toBeTruthy();
    }
  });
  it("monta os parâmetros a partir das variáveis do texto", () => {
    const tpl = templateFor("owner_cancel", { cliente: "Ana", data: "sexta", hora: "10:00", servicos: "Corte", negocio: "Bar", motivo: " Motivo: Chuva\nforte" })!;
    expect(tpl.name).toBe("agd_dono_cancelado");
    expect(tpl.params).toEqual({ negocio: "Bar", cliente: "Ana", data: "sexta", hora: "10:00", servicos: "Corte", motivo: "Chuva forte" });
    expect(templateFor("owner_cancel", { cliente: "Ana", motivo: "" })!.params.motivo).toBe("não informado");
    expect(renderTemplate(tpl)).toBe("Olá! Um horário foi cancelado na Bar.\n\nCliente: Ana.\nEra para sexta às 10:00, serviço Corte.\nMotivo informado: Chuva forte.\n\nO horário já voltou a ficar livre na sua agenda.");
    expect(templateFor("reply", { cliente: "x" })).toBeNull();
    expect(templateFor("confirmation", null)).toBeNull();
  });
  it("parâmetro nunca vai vazio nem com quebra de linha", () => {
    expect(cleanParam("")).toBe("-");
    expect(cleanParam("a\n\nb\tc      d")).toBe("a b c   d");
  });
});

describe("webhook da Meta", () => {
  it("assinatura confere só com o segredo certo", () => {
    const body = '{"a":1}';
    const sig = "sha256=" + createHmac("sha256", "segredo").update(body).digest("hex");
    expect(validMetaSignature(body, sig, "segredo")).toBe(true);
    expect(validMetaSignature(body, sig, "outro")).toBe(false);
    expect(validMetaSignature(body + " ", sig, "segredo")).toBe(false);
    expect(validMetaSignature(body, null, "segredo")).toBe(false);
    expect(validMetaSignature(body, sig, "")).toBe(false);
  });
  it("lê as mensagens de texto e põe o nono dígito nos celulares do Brasil", () => {
    const payload = {
      entry: [{ changes: [{ value: { messages: [
        { from: "551187654321", id: "w1", type: "text", text: { body: "1" } },
        { from: "5511987654321", id: "w2", type: "button", button: { text: "SAIR" } },
        { from: "5511987654321", id: "w3", type: "image" },
      ], statuses: [{ id: "s" }] } }] }],
    };
    expect(parseMetaInbound(payload)).toEqual([
      { fromE164: "+5511987654321", text: "1", id: "w1" },
      { fromE164: "+5511987654321", text: "SAIR", id: "w2" },
    ]);
    expect(parseMetaInbound({})).toEqual([]);
    expect(brMobile("551133334444")).toBe("+551133334444"); // fixo continua igual
  });
});
