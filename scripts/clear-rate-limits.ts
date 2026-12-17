/** Limpa as tentativas de rate limit (usado antes dos testes E2E, que fazem muitos logins seguidos). */
import "dotenv/config";
import { closeDb, platformDb } from "../src/db/client";
import { rateLimitHits } from "../src/db/schema";

async function main() {
  await platformDb().delete(rateLimitHits);
  await closeDb();
}

void main();
