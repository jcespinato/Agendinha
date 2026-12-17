import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("plataforma (celular)", () => {
  test("admin vê os números, entra como suporte e sai", async ({ page }) => {
    await login(page, "admin", "/admin");
    await expect(page.getByTestId("platform-metrics")).toBeVisible();
    const item = page.getByTestId("tenant-item").filter({ hasText: "Lúcia" });
    await item.getByRole("button", { name: "Entrar como suporte" }).click();
    await expect(page.getByTestId("support-banner")).toContainText("Lúcia");
    await page.getByRole("button", { name: "Sair do modo suporte" }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("empreendedor vê a mensalidade; páginas legais abrem", async ({ page }) => {
    await login(page, "joao");
    await page.goto("/app/mensalidade");
    await expect(page.getByRole("heading", { name: "Mensalidade" })).toBeVisible();
    await page.goto("/termos");
    await expect(page.getByRole("heading", { name: "Termos de uso" })).toBeVisible();
    await page.goto("/privacidade");
    await expect(page.getByRole("heading", { name: "Política de privacidade" })).toBeVisible();
  });
});

test.describe("crescimento (celular)", () => {
  test("página pública abre no cadastro; crescimento mostra clientes e cupons; estatísticas mostram listas de clientes", async ({ page }) => {
    await page.goto("/barbeariajoao");
    await expect(page.getByTestId("customer-gate")).toBeVisible();
    await login(page, "joao");
    await page.goto("/app/crescimento");
    await expect(page.getByTestId("coupons")).toContainText("PRIMEIRA10");
    await expect(page.getByTestId("growth-customers")).toBeVisible();
    await expect(page.getByText("Cartão fidelidade")).toHaveCount(0);
    await page.goto("/app/estatisticas");
    await expect(page.getByTestId("stats-top")).toBeVisible();
    await expect(page.getByText("Há tempo sem marcar")).toBeVisible();
    await expect(page.getByText("Quem mais cancelou")).toBeVisible();
  });
});
