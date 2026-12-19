import { expect, test } from "@playwright/test";
import { login, passGate, png } from "./helpers";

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

    // Na página do negócio, os produtos ficam na bolinha flutuante do canto
    await page.goto("/barbeariajoao");
    await passGate(page);
    await page.getByTestId("shop-bubble").click();
    const sheet = page.getByTestId("shop-sheet");
    await expect(sheet.getByText("Pomada modeladora")).toBeVisible();
    await expect(sheet.getByRole("link", { name: "Quero este" }).first()).toHaveAttribute("href", /wa\.me/);
  });

  test("produto novo com foto aparece na bolinha da página", async ({ page }) => {
    await login(page, "lucia");
    await page.goto("/app/produtos");
    // O primeiro cartão da página é o "Novo produto"
    await page.getByLabel("Foto do produto (aparece na bolinha)").first().setInputFiles(await png("#2196f3"));
    await page.getByLabel("Nome", { exact: true }).first().fill("Cerveja long neck");
    await page.getByLabel("Preço (R$)").first().fill("9,90");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByRole("heading", { name: "Cerveja long neck" })).toBeVisible();
    await page.goto("/luciaranails");
    await passGate(page, "Cliente Bolinha", "(21) 99999-0003");
    await page.getByTestId("shop-bubble").click();
    const item = page.getByTestId("shop-sheet").locator("li").filter({ hasText: "Cerveja long neck" });
    await expect(item).toContainText("R$ 9,90");
    await expect(item.locator("img[src*='/api/v1/media/']")).toBeVisible();
  });
});
