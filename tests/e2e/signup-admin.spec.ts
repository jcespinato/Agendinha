import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { login, passGate } from "./helpers";

async function png(color: string) {
  return {
    name: "foto.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 900, height: 700, channels: 3, background: color } }).png().toBuffer(),
  };
}

test.describe("apresentação pública e cadastro pelo admin", () => {
  test("página inicial apresenta o sistema e o auto-cadastro está fechado", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Sua agenda online, pronta em minutos" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Como funciona" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Um plano só, com tudo incluído" })).toBeVisible();
    await expect(page.getByText("R$ 59,90/mês")).toBeVisible();
    await expect(page).toHaveTitle(/^Mozzagenda/);
    const footer = page.getByTestId("company-footer");
    await expect(footer).toContainText("CNPJ 70.684.564/0001-76");
    await expect(footer).toContainText("+55 27 99839-1371");
    await expect(footer.getByRole("img", { name: "Mozzatech" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.goto("/cadastro");
    await expect(page.getByRole("heading", { name: "Cadastro por convite" })).toBeVisible();
    await expect(page.getByLabel("Nome do negócio")).toHaveCount(0);
  });

  test("/admin é só do dono da plataforma", async ({ page }) => {
    await login(page, "joao");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("admin cria empreendimento com serviços, preços e fotos", async ({ page }) => {
    const id = Date.now().toString(36);
    await login(page, "admin", "/admin");
    await page.getByRole("link", { name: "+ Novo empreendimento" }).click();
    await expect(page.getByRole("heading", { name: "Novo empreendimento" })).toBeVisible();

    await page.getByLabel("Nome do negócio").fill(`Ana Unhas ${id}`);
    await expect(page.getByLabel("Endereço da sua página")).toHaveValue(`ana-unhas-${id}`);
    await page.getByLabel("WhatsApp do negócio").fill("(31) 99876-1234");
    await page.getByLabel("Logo ou foto do negócio").setInputFiles(await png("#e91e63"));

    const rows = page.getByTestId("service-row");
    await rows.nth(0).getByLabel("Nome do serviço").fill("Esmaltação em gel");
    await rows.nth(0).getByLabel("Categoria").fill("Mãos");
    await rows.nth(0).getByLabel("Duração").selectOption("60");
    await rows.nth(0).getByLabel("Preço (R$)").fill("60,00");
    await rows.nth(0).getByLabel("Foto do serviço").setInputFiles(await png("#ff9800"));
    await page.getByRole("button", { name: "+ Adicionar serviço" }).click();
    await rows.nth(1).getByLabel("Nome do serviço").fill("Spa dos pés");
    await rows.nth(1).getByLabel("Duração").selectOption("90");
    await rows.nth(1).getByLabel("Preço (R$)").fill("85");

    // Segunda profissional, com os próprios horários
    await page.getByTestId("add-pro").click();
    const pro = page.getByTestId("pro-row").first();
    await pro.getByLabel("Nome do profissional").fill("Bia Manicure");
    await pro.getByLabel("Das", { exact: true }).fill("10:00");
    await pro.getByLabel("Foto (aparece para o cliente escolher)").setInputFiles(await png("#9c27b0"));

    await page.getByLabel("Nome do dono").fill("Ana Teste");
    await page.getByLabel("E-mail do dono").fill(`ana-${id}@teste.dev`);
    await page.getByLabel("Senha inicial do dono").fill("senha12345");
    await page.getByRole("button", { name: "Criar empreendimento" }).click();

    await expect(page).toHaveURL(/\/admin\/negocios\/[0-9a-f-]+\?criado=1/);
    await expect(page.getByText("Empreendimento criado.")).toBeVisible();
    await expect(page.getByTestId("service-editor")).toHaveCount(2);

    // Página pública mostra os serviços com foto e preço
    await page.goto(`/ana-unhas-${id}`);
    await passGate(page);
    // Duas profissionais (dona + Bia): primeiro a escolha pela foto
    const bia = page.getByTestId("pro-card").filter({ hasText: "Bia Manicure" });
    await expect(page.getByTestId("pro-card")).toHaveCount(2);
    await expect(bia.locator("img[src*='/api/v1/media/']")).toBeVisible();
    await bia.click();
    await expect(page.getByTestId("pro-hours")).toContainText("10:00");
    await page.getByTestId("pro-continue").click();
    await expect(page.getByText("Esmaltação em gel")).toBeVisible();
    await expect(page.getByText("1h · R$ 60,00")).toBeVisible();
    await expect(page.getByText("1h30min · R$ 85,00")).toBeVisible();
    const loaded = await page.locator("img[src*='/api/v1/media/']").evaluateAll((imgs) =>
      imgs.map((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0),
    );
    expect(loaded.length).toBe(3); // logo no topo e no destaque + foto do serviço
    expect(loaded.every(Boolean)).toBe(true);

    // O dono entra no painel do novo negócio
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(`ana-${id}@teste.dev`);
    await page.getByLabel("Senha").fill("senha12345");
    await page.getByRole("button", { name: "Entrar" }).click();

    // Senha inicial veio do admin: troca obrigatória antes de usar o painel
    await expect(page).toHaveURL(/\/app\/senha/);
    await expect(page.getByRole("heading", { name: "Crie a sua senha" })).toBeVisible();
    await page.goto("/app/agenda");
    await expect(page).toHaveURL(/\/app\/senha/);
    const pw = page.getByTestId("password-form");
    await pw.getByLabel("Senha inicial (a que você recebeu)").fill("senha12345");
    await pw.getByLabel("Nova senha (pelo menos 8 caracteres)").fill("senha12345");
    await pw.getByLabel("Repita a nova senha").fill("senha12345");
    await pw.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(pw.getByText("Escolha uma senha diferente da atual.")).toBeVisible();
    await pw.getByLabel("Senha inicial (a que você recebeu)").fill("senha12345");
    await pw.getByLabel("Nova senha (pelo menos 8 caracteres)").fill("minha-senha-nova");
    await pw.getByLabel("Repita a nova senha").fill("minha-senha-nova");
    await pw.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(page.getByTestId("password-changed")).toBeVisible();
    await expect(page.getByText(`Ana Unhas ${id}`).first()).toBeVisible();

    // A senha inicial deixa de funcionar; a nova entra direto no painel
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(`ana-${id}@teste.dev`);
    await page.getByLabel("Senha").fill("senha12345");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
    await page.getByLabel("Senha").fill("minha-senha-nova");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await page.goto("/app/equipe");
    await expect(page.getByText("Bia Manicure")).toBeVisible();
  });

  test("admin edita preço de um serviço", async ({ page }) => {
    await login(page, "admin", "/admin");
    const item = page.getByTestId("tenant-item").filter({ hasText: "Lúcia Ra Nails" });
    await item.getByRole("link", { name: "Gerenciar" }).click();
    const editor = page.getByTestId("service-editor").filter({ has: page.locator("summary span.font-medium", { hasText: /^Mão$/ }) });
    await editor.locator("summary").click();
    await expect(editor.getByTestId("service-hours")).toBeVisible();
    await editor.getByLabel("Preço (R$)").fill("38,00");
    await editor.getByRole("button", { name: "Salvar serviço" }).click();
    await expect(editor.getByText("Alterações salvas.")).toBeVisible();
    await page.goto("/luciaranails");
    await passGate(page);
    await expect(page.getByText("1h · R$ 38,00")).toBeVisible();
  });

  test("admin lista negócios e suspende/reativa", async ({ page }) => {
    await login(page, "admin", "/admin");
    await expect(page).toHaveURL(/\/admin$/);
    const item = page.getByTestId("tenant-item").filter({ hasText: "Lúcia Ra Nails" });
    await expect(page.getByTestId("tenant-item").filter({ hasText: "Barbearia do João" })).toBeVisible();

    await item.getByRole("button", { name: "Suspender" }).click();
    await expect(item.getByText("Suspenso")).toBeVisible();
    await page.goto("/luciaranails");
    await expect(page.getByText("Esta página está indisponível no momento.")).toBeVisible();

    await page.goto("/admin");
    await item.getByRole("button", { name: "Reativar" }).click();
    await expect(item.getByText("Ativo")).toBeVisible();
    await page.goto("/luciaranails");
    await passGate(page);
    await expect(page.getByText("Pé e Mão Tradicional")).toBeVisible();
  });
});
