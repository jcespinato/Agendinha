/**
 * Aplica as migrações (como dono do banco) e prepara o papel da aplicação.
 *   DATABASE_ADMIN_URL → dono das tabelas (roda as migrações)
 *   DATABASE_URL       → papel da aplicação (sem BYPASSRLS), criado/atualizado aqui
 */
import "dotenv/config";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Nome de papel inválido: ${name}`);
  return `"${name}"`;
}

export async function runMigrations(adminUrl: string, appUrl: string): Promise<void> {
  const app = new URL(appUrl);
  const appUser = decodeURIComponent(app.username);
  const appPassword = decodeURIComponent(app.password);
  const role = ident(appUser);

  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(727274)");
    const exists = await client.query("select 1 from pg_roles where rolname = $1", [appUser]);
    if (exists.rowCount === 0) {
      await client.query(`create role ${role} login nosuperuser nobypassrls nocreatedb nocreaterole`);
    }
    await client.query(`alter role ${role} with login password ${client.escapeLiteral(appPassword)}`);
    const attrs = await client.query("select rolsuper, rolbypassrls from pg_roles where rolname = $1", [appUser]);
    if (attrs.rows[0].rolsuper || attrs.rows[0].rolbypassrls) {
      throw new Error(`O papel ${appUser} não pode ser superusuário nem ter BYPASSRLS (quebraria o isolamento).`);
    }

    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });

    // Permissões do papel da aplicação (refeitas a cada execução para cobrir tabelas novas).
    await client.query(`grant usage on schema public to ${role}`);
    await client.query(`grant select, insert, update, delete on all tables in schema public to ${role}`);
    await client.query(`grant usage, select on all sequences in schema public to ${role}`);
    // Fila de jobs (pg-boss) num schema próprio, de propriedade da aplicação.
    // O dono vira membro do papel da aplicação para poder entregar o schema a ele.
    await client.query(`grant ${role} to current_user`).catch(() => {});
    await client.query(`create schema if not exists pgboss authorization ${role}`);
    await client.query(`alter schema pgboss owner to ${role}`);
  } finally {
    await client.query("select pg_advisory_unlock(727274)").catch(() => {});
    await client.end();
  }
}

const isMain = process.argv[1] && /migrate\.ts$/.test(process.argv[1]);
if (isMain) {
  const adminUrl = process.env.DATABASE_ADMIN_URL;
  const appUrl = process.env.DATABASE_URL;
  if (!adminUrl || !appUrl) {
    console.error("Defina DATABASE_ADMIN_URL e DATABASE_URL (veja .env.example).");
    process.exit(1);
  }
  runMigrations(adminUrl, appUrl)
    .then(() => console.log("Migrações aplicadas."))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
