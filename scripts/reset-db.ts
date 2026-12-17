/** Apaga e recria o schema public do banco de DATABASE_ADMIN_URL (só para desenvolvimento/teste). */
import "dotenv/config";
import { Client } from "pg";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("reset-db não roda em produção");
  const client = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await client.connect();
  await client.query("drop schema if exists public cascade");
  await client.query("drop schema if exists drizzle cascade");
  await client.query("drop schema if exists pgboss cascade");
  await client.query("create schema public");
  await client.end();
  console.log("Banco limpo.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
