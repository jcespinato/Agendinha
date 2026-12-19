import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("painel do empreendedor (celular)", () => {
  test("/app exige login", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
  });

  test("senha errada mostra erro", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("joao@barbeariajoao.com.br");
    await page.getByLabel("Senha").fill("errada123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "incorretos" })).toHaveText("E-mail ou senha incorretos.");
  });

  test("João vê só a barbearia; Lúcia vê só o estúdio", async ({ page }) => {
    await login(page, "joao");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText("Barbearia do João").first()).toBeVisible();
    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    const list = page.getByTestId("customer-list");
    await expect(list.getByText("Carlos Eduardo Santos")).toBeVisible();
    await expect(list.getByText("Juliana Souza")).toHaveCount(0);

    await page.context().clearCookies();
    await login(page, "lucia");
    await expect(page.getByText("Lúcia Ra Nails").first()).toBeVisible();
    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    await expect(page.getByTestId("customer-list").getByText("Juliana Souza")).toBeVisible();
    await expect(page.getByTestId("customer-list").getByText("Carlos Eduardo Santos")).toHaveCount(0);
  });

  test("API do painel com a sessão do João não traz clientes da Lúcia", async ({ page }) => {
    await login(page, "joao");
    const res = await page.request.get("/api/v1/customers");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("Carlos Eduardo Santos");
    expect(text).not.toContain("Juliana Souza");
  });

  test("sair encerra a sessão", async ({ page }) => {
    await login(page, "joao");
    // No celular, o Sair fica no menu "Mais" da barra de baixo
    await page.getByTestId("mobile-more").click();
    await expect(page.getByTestId("mobile-menu")).toBeVisible();
    await expect(page.getByTestId("mobile-menu").getByRole("link", { name: "Serviços" })).toBeVisible();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("equipe e automações ficam com a Mozzatech (celular)", () => {
  test("empreendedor não inclui profissional nem muda mensagens; o admin, pelo modo suporte, sim", async ({ page }) => {
    await login(page, "lucia");
    await page.goto("/app/equipe");
    await expect(page.getByTestId("team-add-contact")).toBeVisible();
    await expect(page.getByTestId("team-add-contact").getByRole("link", { name: "Pedir pelo WhatsApp" })).toHaveAttribute("href", /wa\.me\/5527998391371/);
    await expect(page.getByRole("heading", { name: "Adicionar profissional" })).toHaveCount(0);
    await page.goto("/app/automacoes");
    await expect(page.getByTestId("automations-managed")).toBeVisible();
    await page.getByTestId("automation").first().locator("summary").click();
    await expect(page.getByTestId("automation").first().locator("textarea")).toHaveCount(0);

    // Admin entra como suporte no negócio da Lúcia e vê os formulários
    await page.context().clearCookies();
    await login(page, "admin", "/admin");
    const row = page.locator("div").filter({ hasText: "/luciaranails" }).filter({ has: page.getByRole("button", { name: "Entrar como suporte" }) }).last();
    await row.getByRole("button", { name: "Entrar como suporte" }).click();
    await expect(page.getByTestId("support-banner")).toBeVisible();
    await page.goto("/app/equipe");
    await expect(page.getByRole("heading", { name: "Adicionar profissional" })).toBeVisible();
    await page.goto("/app/automacoes");
    await expect(page.getByTestId("automations-managed")).toHaveCount(0);
    await page.getByTestId("automation").first().locator("summary").click();
    await expect(page.getByTestId("automation").first().locator("textarea")).toBeVisible();
  });

  test("painel oferece salvar como app, com ícone, manifesto e prévia do link", async ({ page, request }) => {
    await login(page, "lucia");
    await expect(page.getByTestId("install-app")).toContainText("Lúcia");
    await page.getByTestId("install-app-button").click();
    await expect(page.getByTestId("install-app-help")).toBeVisible();
    const manifest = await (await request.get("/luciaranails/painel.webmanifest")).json();
    expect(manifest.start_url).toBe("/app");
    expect(manifest.name).toContain("Lúcia");
    const icon = await request.get(manifest.icons[0].src);
    expect(icon.headers()["content-type"]).toBe("image/png");
    const preview = await request.get("/luciaranails/previa.jpg");
    expect(preview.headers()["content-type"]).toBe("image/jpeg");
    await page.goto("/luciaranails");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/luciaranails\/previa\.jpg/);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/luciaranails/icone/180");
  });
});
