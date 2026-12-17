import { expect, test } from "@playwright/test";

/** LGPD e SEO: documentos legais, links no rodapé, aceite no cadastro, robots, sitemap e cabeçalhos. */
test.describe("documentos legais e SEO", () => {
  for (const [path, title] of [
    ["/privacidade", "Política de Privacidade"],
    ["/termos", "Termos de Uso"],
    ["/cookies", "Política de Cookies"],
  ] as const) {
    test(`${path} abre com título, canonical e sem cookies`, async ({ page, context }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveTitle(new RegExp(title));
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${path}$`));
      expect(await context.cookies()).toEqual([]);
    });
  }

  test("a política tem a seção de direitos do titular com o contato do encarregado", async ({ page }) => {
    await page.goto("/privacidade#titular");
    await expect(page.getByRole("heading", { name: /Seus direitos/ })).toBeVisible();
    await expect(page.getByText(/encarregado de dados em/)).toBeVisible();
  });

  test("rodapés têm links para Privacidade, Termos e Cookies", async ({ page }) => {
    for (const path of ["/", "/login", "/cadastro", "/barbeariajoao"]) {
      await page.goto(path);
      const nav = page.getByRole("navigation", { name: "Documentos legais" });
      await expect(nav.getByRole("link", { name: "Privacidade" }), path).toHaveAttribute("href", "/privacidade");
      await expect(nav.getByRole("link", { name: "Termos de uso" }), path).toHaveAttribute("href", "/termos");
      await expect(nav.getByRole("link", { name: "Cookies" }), path).toHaveAttribute("href", "/cookies");
    }
  });

  test("visitar a página de um negócio não cria cookie", async ({ page, context }) => {
    await page.goto("/barbeariajoao");
    expect(await context.cookies()).toEqual([]);
  });

  test("cadastro mostra a finalidade e o aceite com links para os documentos", async ({ page }) => {
    await page.goto("/cadastro");
    await expect(page.getByText(/Usamos estes dados para criar sua conta/)).toBeVisible();
    const form = page.locator("form");
    await expect(form.getByRole("link", { name: "termos de uso" })).toHaveAttribute("href", "/termos");
    await expect(form.getByRole("link", { name: "política de privacidade" })).toHaveAttribute("href", "/privacidade");
    await expect(page.getByLabel(/Li e aceito/)).not.toBeChecked();
  });

  test("link do WhatsApp externo usa noopener noreferrer", async ({ page }) => {
    await page.goto("/barbeariajoao");
    const wa = page.getByRole("link", { name: /Fale no WhatsApp/ });
    await expect(wa).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("robots.txt, sitemap.xml e cabeçalhos de segurança", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /app");
    expect(robots).toContain("Sitemap:");
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    const xml = await sitemap.text();
    expect(xml).toContain("/barbeariajoao</loc>");
    expect(xml).toContain("/privacidade</loc>");
    const res = await request.get("/");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
  });
});
