import { Client } from "pg";
import { runMigrations } from "../../scripts/migrate";
import { TEST_ADMIN_URL, TEST_APP_URL } from "./test-env";

/** Recria o banco de teste do zero e aplica as migrações. */
export default async function setup() {
  if (!TEST_ADMIN_URL || !TEST_APP_URL) throw new Error("Defina TEST_DATABASE_ADMIN_URL e TEST_DATABASE_URL");
  const client = new Client({ connectionString: TEST_ADMIN_URL });
  await client.connect();
  await client.query("drop schema if exists public cascade");
  await client.query("drop schema if exists drizzle cascade");
  await client.query("drop schema if exists pgboss cascade");
  await client.query("create schema public");
  await client.end();
  await runMigrations(TEST_ADMIN_URL, TEST_APP_URL);
}
