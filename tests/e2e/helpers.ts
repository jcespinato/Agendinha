import { expect, type Page } from "@playwright/test";

export const USERS = {
  joao: { email: "joao@barbeariajoao.com.br", password: process.env.SEED_PASSWORD ?? "senha12345" },
  lucia: { email: "lucia@luciaranails.com.br", password: process.env.SEED_PASSWORD ?? "senha12345" },
  admin: { email: process.env.ADMIN_EMAIL ?? "admin@exemplo.com.br", password: process.env.ADMIN_PASSWORD ?? "admin12345" },
};

export async function login(page: Page, who: keyof typeof USERS, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("E-mail").fill(USERS[who].email);
  await page.getByLabel("Senha").fill(USERS[who].password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
