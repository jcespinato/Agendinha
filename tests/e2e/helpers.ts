import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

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

/** Passa pela primeira tela da página pública (cadastro com nome e WhatsApp). */
export async function passGate(page: Page, name = "Cliente E2E", phone = "(21) 99999-0002") {
  const gate = page.getByTestId("customer-gate");
  await expect(gate).toBeVisible();
  await gate.getByLabel("Seu nome").fill(name);
  await gate.getByLabel("Seu WhatsApp").fill(phone);
  await page.getByTestId("gate-submit").click();
  await expect(gate).toHaveCount(0);
}

/** Foto de teste (cor lisa) para os campos de upload. */
export async function png(color: string) {
  return {
    name: "foto.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 900, height: 700, channels: 3, background: color } }).png().toBuffer(),
  };
}
