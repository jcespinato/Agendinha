/** URLs do banco de teste (separado do de desenvolvimento). */
import "dotenv/config";

function withDb(url: string | undefined, db: string): string | undefined {
  if (!url) return undefined;
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

// `||` (e não `??`): no .env copiado do exemplo essas variáveis existem, mas vazias.
export const TEST_ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL || withDb(process.env.DATABASE_ADMIN_URL, "agendinha_test")!;
export const TEST_APP_URL = process.env.TEST_DATABASE_URL || withDb(process.env.DATABASE_URL, "agendinha_test")!;
