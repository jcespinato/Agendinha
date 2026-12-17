import { execSync } from "node:child_process";

export default function globalSetup() {
  if (process.env.E2E_SKIP_SEED) return;
  execSync("pnpm -s db:seed", { stdio: "inherit" });
  execSync("pnpm -s exec tsx scripts/clear-rate-limits.ts", { stdio: "inherit" });
}
