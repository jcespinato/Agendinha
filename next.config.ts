import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ver docs/DECISOES.md (D-03): todas as páginas são dinâmicas (dados por negócio),
  // por isso o modelo de Cache Components fica desligado.
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2", "pg", "pg-boss", "sharp"],
  experimental: {
    // Cadastro de negócio no /admin envia logo + fotos dos serviços (já reduzidas no navegador).
    serverActions: { bodySizeLimit: "25mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
