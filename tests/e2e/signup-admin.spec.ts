import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("cadastro e administração", () => {
  test("auto-cadastro cria o negócio, abre o painel e a página pública", async ({ page }) => {
    const id = Date.now().toString(36);
    await page.goto("/cadastro");
    await page.getByLabel("Seu nome").fill("Ana Teste");
    await page.getByLabel("Nome do negócio").fill(`Ana Unhas ${id}`);
    await expect(page.getByLabel("Endereço da sua página")).toHaveValue(`ana-unhas-${id}`);
    await expect(page.getByText("Disponível")).toBeVisible();
    await page.getByLabel("WhatsApp do negócio").fill("(31) 99876-1234");
    await page.getByLabel("E-mail").fill(`ana-${id}@teste.dev`);
    await page.getByLabel("Senha").fill("senha12345");
    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole("button", { name: /Criar conta/ }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText(`Ana Unhas ${id}`).first()).toBeVisible();
    await expect(page.getByText(/Teste grátis até/)).toBeVisible();
    await page.goto(`/ana-unhas-${id}`);
    await expect(page.getByText(`Ana Unhas ${id}`).first()).toBeVisible();
  });

  test("verificação de slug em tempo real recusa reservado e em uso", async ({ page }) => {
    await page.goto("/cadastro");
    const slug = page.getByLabel("Endereço da sua página");
    await slug.fill("admin");
    await expect(page.getByText("Esse endereço é reservado. Escolha outro.")).toBeVisible();
    await slug.fill("barbeariajoao");
    await expect(page.getByText("Esse endereço já está em uso.")).toBeVisible();
  });

  test("/admin é só do dono da plataforma", async ({ page }) => {
    await login(page, "joao");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("admin lista negócios e suspende/reativa", async ({ page }) => {
    await login(page, "admin", "/admin");
    await expect(page).toHaveURL(/\/admin$/);
    const row = page.getByTestId("tenant-table").getByRole("row", { name: /Lúcia Ra Nails/ });
    await expect(row).toBeVisible();
    await expect(page.getByTestId("tenant-table").getByRole("row", { name: /Barbearia do João/ })).toBeVisible();

    await row.getByRole("button", { name: "Suspender" }).click();
    await expect(row.getByText("Suspenso")).toBeVisible();
    await page.goto("/luciaranails");
    await expect(page.getByText("Esta página está indisponível no momento.")).toBeVisible();

    await page.goto("/admin");
    await row.getByRole("button", { name: "Reativar" }).click();
    await expect(row.getByText("Ativo")).toBeVisible();
    await page.goto("/luciaranails");
    await expect(page.getByText("Pé e Mão Tradicional")).toBeVisible();
  });
});
