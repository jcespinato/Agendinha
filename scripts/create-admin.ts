/**
 * Cria (ou atualiza a senha de) uma conta de dono da plataforma, que acessa /admin.
 *   ADMIN_NEW_PASSWORD="senha-forte" pnpm -s admin:create email@dominio.com "Seu nome"
 * A senha vem da variável de ambiente para não aparecer na tela nem no histórico.
 * (Ainda aceita o formato antigo: pnpm admin:create email "senha" "Nome".)
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { closeDb, platformDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/server/auth/password";

async function main() {
  const args = process.argv.slice(2);
  const fromEnv = process.env.ADMIN_NEW_PASSWORD;
  const [emailArg, password, name = "Dono da plataforma"] = fromEnv ? [args[0], fromEnv, args[1]] : args;
  const email = emailArg?.trim().toLowerCase();
  if (!email || !password || password.length < 10) {
    console.error('Uso: ADMIN_NEW_PASSWORD="senha com 10+ caracteres" pnpm -s admin:create email "Nome"');
    process.exit(1);
  }
  const db = platformDb();
  const passwordHash = await hashPassword(password);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    await db.update(users).set({ passwordHash, isPlatformAdmin: true, name }).where(eq(users.id, existing.id));
    console.log(`✓ ${email} agora é dono da plataforma (senha atualizada).`);
  } else {
    await db.insert(users).values({ email, name, passwordHash, isPlatformAdmin: true });
    console.log(`✓ Conta ${email} criada com acesso a /admin.`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
