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
  // Endereços públicos do conector MCP (SDD §5.4) atendidos por rotas em /api (entram na matriz de isolamento).
  async rewrites() {
    return [
      { source: "/mcp", destination: "/api/mcp" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/protected-resource" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/metadata" },
      { source: "/oauth/register", destination: "/api/oauth/register" },
      { source: "/oauth/token", destination: "/api/oauth/token" },
      { source: "/oauth/revoke", destination: "/api/oauth/revoke" },
    ];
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
