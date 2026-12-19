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

test.describe("aparência da página (celular)", () => {
  test("empreendedor troca cor, fonte e capa; a página do cliente muda; depois volta ao original", async ({ page }) => {
    const sharp = (await import("sharp")).default;
    const cover = await sharp({ create: { width: 1200, height: 600, channels: 3, background: "#c2185b" } }).jpeg().toBuffer();
    await login(page, "joao");
    await page.goto("/app/configuracoes");
    const form = page.getByTestId("appearance-form");
    await form.getByRole("button", { name: "#c2185b" }).click();
    await form.getByTestId("font-elegante").click();
    await form.getByTestId("bg-grade").click();
    await expect(page.getByTestId("appearance-preview")).toHaveClass(/pbg-grade/);
    await form.getByLabel("Foto de capa (opcional, aparece no topo)").setInputFiles({ name: "capa.jpg", mimeType: "image/jpeg", buffer: cover });
    // A prévia muda antes de salvar
    await expect(page.getByTestId("appearance-preview")).toHaveAttribute("style", /--brand: ?#c2185b/i);
    await page.getByTestId("appearance-save").click();
    await expect(page.getByText("Aparência salva.")).toBeVisible();

    await page.goto("/barbeariajoao");
    const root = page.locator("div[style*='--brand']").first();
    await expect(root).toHaveAttribute("style", /#c2185b/i);
    await expect(root).toHaveAttribute("style", /Playfair Display/);
    await expect(root).toHaveClass(/pbg-grade/);
    await expect(page.getByTestId("business-cover")).toBeVisible();
    const family = await page.getByRole("heading", { name: "Barbearia do João" }).evaluate((h) => getComputedStyle(h).fontFamily);
    expect(family).toContain("Playfair Display");

    // Volta ao original para os outros testes
    await page.goto("/app/configuracoes");
    await form.getByRole("button", { name: "#1f4e5f" }).click();
    await form.getByTestId("font-moderna").click();
    await form.getByTestId("bg-liso").click();
    await form.getByText("Tirar a foto de capa").click();
    await page.getByTestId("appearance-save").click();
    await expect(page.getByText("Aparência salva.")).toBeVisible();
  });

  test("tema pronto troca cor, letra e fundo de uma vez", async ({ page }) => {
    await login(page, "lucia");
    await page.goto("/app/configuracoes");
    const form = page.getByTestId("appearance-form");
    await form.getByTestId("theme-natural").click();
    await expect(form.getByTestId("font-arredondada")).toHaveClass(/border-accent/);
    await expect(form.getByTestId("bg-pontos")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("appearance-preview")).toHaveAttribute("style", /#2e7d32/i);
    await expect(page.getByTestId("appearance-preview")).toHaveClass(/pbg-pontos/);
  });
});
