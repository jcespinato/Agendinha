import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("agendamento pelo link (celular)", () => {
  test("cliente marca em 4 passos com nome e WhatsApp, depois cancela pelo link", async ({ page }) => {
    await page.goto("/luciaranails");
    const free = page.locator("[data-testid=calendar] button[data-status=free]");
    await expect(free.first()).toBeVisible();
    await free.first().click();

    await expect(page.getByText("Passo 2 de 4 · Serviço")).toBeVisible();
    await page.getByTestId("flow-services").getByRole("button", { name: /^Mão/ }).click();
    await page.getByRole("button", { name: /Continuar/ }).click();

    await expect(page.getByText("Passo 3 de 4 · Horário")).toBeVisible();
    await page.getByTestId("flow-times").first().getByRole("button").first().click();

    await expect(page.getByText("Passo 4 de 4 · Confirmação")).toBeVisible();
    const confirm = page.getByTestId("confirm-booking");
    await expect(confirm).toBeDisabled(); // nome, WhatsApp e consentimento são obrigatórios
    await page.getByLabel("Seu nome").fill("Teste E2E");
    await page.getByLabel("Seu WhatsApp").fill("(21) 99999-0001");
    await page.getByRole("checkbox").check();
    await confirm.click();

    await expect(page.getByTestId("booking-done")).toContainText("Horário marcado!");
    await page.getByTestId("manage-link").click();
    await expect(page.getByText("Confirmado")).toBeVisible();

    await page.getByTestId("cancel").click();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByText("Horário cancelado.")).toBeVisible();
    await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();

    await page.goto("/luciaranails/meus-horarios");
    await expect(page.getByText("Mão").first()).toBeVisible();
  });

  test("WhatsApp inválido é recusado", async ({ page }) => {
    await page.goto("/barbeariajoao");
    await page.locator("[data-testid=calendar] button[data-status=free]").first().click();
    await page.getByTestId("flow-services").getByRole("button").first().click();
    await page.getByRole("button", { name: /Continuar/ }).click();
    await page.getByTestId("flow-times").first().getByRole("button").first().click();
    await page.getByLabel("Seu nome").fill("Teste");
    await page.getByLabel("Seu WhatsApp").fill("123");
    await page.getByRole("checkbox").check();
    await page.getByTestId("confirm-booking").click();
    await expect(page.getByText("WhatsApp inválido.")).toBeVisible();
  });
});

test.describe("agenda do painel (celular)", () => {
  test("João agenda um cliente novo pelo painel e vê na agenda", async ({ page }) => {
    await login(page, "joao");
    // Uma terça-feira qualquer no futuro, para não colidir com execuções anteriores.
    const tuesday = new Date(Date.UTC(2027, 5, 8 + 7 * Math.floor(Math.random() * 100))).toISOString().slice(0, 10);
    await page.goto(`/app/agenda?d=${tuesday}&v=dia`);
    await page.getByTestId("new-appointment").click();
    await page.locator("input[name=new-name]").fill("Cliente Balcão");
    await page.locator("input[name=new-phone]").fill("(11) 95555-0001");
    await page.getByRole("button", { name: /Corte masculino/ }).click();
    await page.getByTestId("panel-slots").getByRole("button").first().click();
    await page.getByTestId("save-appointment").click();
    const block = page.getByTestId("agenda-appt").filter({ hasText: "Cliente Balcão" });
    await expect(block).toBeVisible();
    await block.click();
    await page.getByTestId("status-completed").click();
    await expect(page.getByTestId("appt-detail")).toHaveCount(0);
  });

  test("telas de cadastro abrem", async ({ page }) => {
    await login(page, "joao");
    for (const [path, text] of [
      ["/app/servicos", "Corte masculino"],
      ["/app/equipe", "Pedro Alves"],
      ["/app/configuracoes", "Regras de agendamento"],
      ["/app/agendamentos", "agendamentos"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByText(text).first()).toBeVisible();
    }
    await expect(page.getByTestId("qr").or(page.getByText("agendamentos").first())).toBeVisible();
  });
});
