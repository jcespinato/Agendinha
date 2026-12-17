import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("financeiro (celular)", () => {
  test("abre a comanda pelo A receber e registra o pagamento do que falta", async ({ page }) => {
    await login(page, "joao");
    await page.goto("/app/financeiro");
    await expect(page.getByTestId("receivables")).toBeVisible();
    await page.getByTestId("receivables").locator('a[href^="/app/atendimento/"]').first().click();
    await expect(page.getByTestId("comanda")).toBeVisible();
    const balance = page.getByTestId("comanda-balance");
    await page.getByRole("radio", { name: "Dinheiro" }).click();
    await page.getByTestId("pay-submit").click();
    await expect(balance).toHaveText(/R\$\s0,00/);
  });

  test("estatísticas, caixa, comissões e loja abrem", async ({ page }) => {
    await login(page, "joao");
    await page.goto("/app/estatisticas");
    await expect(page.getByTestId("kpis")).toBeVisible();
    await page.goto("/app/financeiro?aba=caixa");
    await expect(page.getByTestId("cash")).toBeVisible();
    await page.goto("/app/financeiro?aba=comissoes");
    await expect(page.getByTestId("commissions")).toBeVisible();
    await page.goto("/barbeariajoao/loja");
    await expect(page.getByTestId("shop").getByText("Pomada modeladora")).toBeVisible();
  });
});
