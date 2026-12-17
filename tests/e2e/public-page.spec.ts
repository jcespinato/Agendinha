import { expect, test } from "@playwright/test";
import { passGate } from "./helpers";

test.describe("página pública do negócio (celular)", () => {
  test("/barbeariajoao mostra cabeçalho, passos, serviços e rodapé", async ({ page }) => {
    await page.goto("/barbeariajoao");
    await expect(page).toHaveTitle("Barbearia do João");
    await expect(page.getByRole("heading", { name: "Barbearia do João" })).toBeVisible();
    const hero = page.getByTestId("business-hero");
    await expect(hero).toContainText("Horário");
    await expect(hero).toContainText("Atende");
    await expect(page.getByTestId("business-instagram")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Antes de agendar, seu cadastro" })).toBeVisible();
    await passGate(page);
    await expect(page.getByRole("heading", { name: "Agende seu horário" })).toBeVisible();
    await expect(page.getByText("Passo 1 de 4 · Serviço")).toBeVisible();
    await expect(page.getByText("Corte masculino")).toBeVisible();
    await expect(page.getByTestId("reviews")).toHaveCount(0);
    await expect(page.getByTestId("gallery")).toHaveCount(0);
    await expect(page.getByText("30min · R$ 45,00")).toBeVisible();
    await expect(page.getByRole("link", { name: "Dúvidas? Fale no WhatsApp" })).toHaveAttribute("href", /wa\.me\/5511981234567/);
    await expect(page.getByRole("link", { name: "Crie a sua" })).toHaveAttribute("href", "/");
  });

  test("/luciaranails tem a própria cor e serviços", async ({ page }) => {
    await page.goto("/luciaranails");
    await passGate(page);
    await expect(page.getByText("Pé e Mão Tradicional")).toBeVisible();
    await expect(page.getByText("2h · R$ 70,00")).toBeVisible();
    await expect(page.getByText("Corte masculino")).toHaveCount(0);
    const style = await page.locator("div[style*='--brand']").first().getAttribute("style");
    expect(style).toContain("#b4693e");
  });

  test("slug inexistente dá 404", async ({ page }) => {
    const res = await page.goto("/nao-existe-esse");
    expect(res?.status()).toBe(404);
  });

  test("sem rolagem horizontal no celular", async ({ page }) => {
    await page.goto("/barbeariajoao");
    await expect(page.getByTestId("customer-gate")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await passGate(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
