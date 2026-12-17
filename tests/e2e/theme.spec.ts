import { expect, test } from "@playwright/test";

test.describe("tema claro e escuro", () => {
  test("segue o sistema e o botão alterna e lembra a escolha", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/barbeariajoao");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "light");
    const bgLight = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    await page.getByRole("button", { name: "Mudar para o tema escuro" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    const bgDark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bgDark).toBe("rgb(20, 21, 28)"); // #14151c, como no mozzatech.com.br
    expect(bgDark).not.toBe(bgLight);

    // A escolha vale nas outras páginas e após recarregar
    await page.goto("/login");
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Mudar para o tema claro" }).click();
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");
  });

  test("abre escuro quando o celular está no modo escuro", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
