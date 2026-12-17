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
  // Cabeçalhos de segurança (RNF-06). O CSP fica no básico (sem nonce) para não quebrar o Next.
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https:; object-src 'none'" },
    ];
    if (process.env.NODE_ENV === "production" && process.env.APP_URL?.startsWith("https://")) {
      common.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
    }
    return [{ source: "/:path*", headers: common }];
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
