import { expect, test } from "@playwright/test";
import { login, passGate } from "./helpers";

test.describe("agendamento pelo link (celular)", () => {
  test("cliente faz o cadastro, marca em 4 passos (serviço, dia, horário) e cancela pelo link", async ({ page }) => {
    await page.goto("/luciaranails");
    await expect(page.getByTestId("business-hero")).toContainText("Segunda a Sábado");
    await expect(page.getByTestId("customer-gate")).toBeVisible();
    await expect(page.getByTestId("flow-services")).toHaveCount(0); // sem cadastro, sem agenda
    await passGate(page, "Teste E2E", "(21) 99999-0001");

    await expect(page.getByText("Passo 1 de 4 · Serviço")).toBeVisible();
    await page.getByTestId("flow-services").getByRole("button", { name: /^Mão/ }).click();
    await page.getByRole("button", { name: /Continuar/ }).click();

    await expect(page.getByText("Passo 2 de 4 · Data")).toBeVisible();
    // Um dia com folga: o cliente só desmarca sozinho até 1 dia antes.
    const free = page.locator("[data-testid=calendar] button[data-status=free]");
    await expect(free.first()).toBeVisible();
    const limit = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    let dates = await free.evaluateAll((els) => els.map((e) => e.getAttribute("data-date")!));
    if (!dates.some((d) => d >= limit)) {
      await page.getByRole("button", { name: "Próximo mês" }).click();
      await expect(free.first()).toBeVisible();
      dates = await free.evaluateAll((els) => els.map((e) => e.getAttribute("data-date")!));
    }
    await page.locator(`[data-testid=calendar] button[data-date="${dates.find((d) => d >= limit)}"]`).click();

    await expect(page.getByText("Passo 3 de 4 · Horário")).toBeVisible();
    await page.getByTestId("flow-times").first().getByRole("button").first().click();

    await expect(page.getByText("Passo 4 de 4 · Confirmação")).toBeVisible();
    await expect(page.getByTestId("signed-as")).toContainText("Teste E2E");
    await page.getByTestId("confirm-booking").click();

    await expect(page.getByTestId("booking-done")).toContainText("Horário marcado!");
    await expect(page.getByTestId("notify-business")).toHaveAttribute("href", /^https:\/\/wa\.me\/\d+\?text=Ol%C3%A1!%20Aqui%20%C3%A9%20/);
    await page.getByTestId("manage-link").click();
    await expect(page.getByText("Confirmado")).toBeVisible();

    await page.getByTestId("cancel").click();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByText("Horário cancelado.")).toBeVisible();
    await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();

    await page.goto("/luciaranails/meus-horarios");
    await expect(page.getByText("Mão").first()).toBeVisible();

    // Cadastro lembrado neste aparelho: volta direto para a agenda.
    await page.goto("/luciaranails");
    await expect(page.getByText("Passo 1 de 4 · Serviço")).toBeVisible();
  });

  test("WhatsApp inválido é recusado no cadastro", async ({ page }) => {
    await page.goto("/barbeariajoao");
    const gate = page.getByTestId("customer-gate");
    await gate.getByLabel("Seu nome").fill("Teste");
    await gate.getByLabel("Seu WhatsApp").fill("123");
    await page.getByTestId("gate-submit").click();
    await expect(page.getByText("WhatsApp inválido.")).toBeVisible();
    await expect(gate).toBeVisible();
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
    await expect(page.getByTestId("day-list")).toContainText("Cliente Balcão");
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
      await expect(page.getByText(text).locator("visible=true").first()).toBeVisible();
    }
    await expect(page.getByTestId("qr").or(page.getByText("agendamentos").locator("visible=true").first())).toBeVisible();
  });
});
