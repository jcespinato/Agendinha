/**
 * Cria (ou atualiza a senha de) uma conta de dono da plataforma, que acessa /admin.
 *   pnpm admin:create email@dominio.com "senha-forte" "Seu nome"
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { closeDb, platformDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/server/auth/password";

async function main() {
  const [emailArg, password, name = "Dono da plataforma"] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  if (!email || !password || password.length < 10) {
    console.error('Uso: pnpm admin:create email "senha com 10+ caracteres" "Nome"');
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
