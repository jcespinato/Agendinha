import { expect, test } from "@playwright/test";

test.describe("página pública do negócio (celular)", () => {
  test("/barbeariajoao mostra cabeçalho, passos, serviços e rodapé", async ({ page }) => {
    await page.goto("/barbeariajoao");
    await expect(page).toHaveTitle("Barbearia do João");
    await expect(page.getByText("Barbearia do João").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Agende seu horário" })).toBeVisible();
    await expect(page.getByText("Passo 1 de 4 · Data")).toBeVisible();
    await expect(page.getByText("Ao finalizar, você entra com seu WhatsApp")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cabelo" })).toBeVisible();
    await expect(page.getByText("Corte masculino")).toBeVisible();
    await expect(page.getByText("30min · R$ 45,00")).toBeVisible();
    await expect(page.getByRole("link", { name: "Dúvidas? Fale no WhatsApp" })).toHaveAttribute("href", /wa\.me\/5511981234567/);
    await expect(page.getByRole("link", { name: "Crie a sua" })).toHaveAttribute("href", "/cadastro");
  });

  test("/luciaranails tem a própria cor e serviços", async ({ page }) => {
    await page.goto("/luciaranails");
    await expect(page.getByText("Pé e Mão Tradicional")).toBeVisible();
    await expect(page.getByText("2h · R$ 70,00")).toBeVisible();
    await expect(page.getByText("Corte masculino")).toHaveCount(0);
    const accent = await page.locator("div[style*='--accent']").first().getAttribute("style");
    expect(accent).toContain("#B4693E");
  });

  test("slug inexistente dá 404", async ({ page }) => {
    const res = await page.goto("/nao-existe-esse");
    expect(res?.status()).toBe(404);
  });

  test("sem rolagem horizontal no celular", async ({ page }) => {
    await page.goto("/barbeariajoao");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
