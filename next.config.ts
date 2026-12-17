import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança que não mudam o comportamento do site (ver docs/SEGURANCA.md).
 * CSP e HSTS ficam como sugestão naquele arquivo: precisam ser testados no domínio final.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Ver docs/DECISOES.md (D-03): todas as páginas são dinâmicas (dados por negócio),
  // por isso o modelo de Cache Components fica desligado.
  output: "standalone",
  serverExternalPackages: ["@node-rs/argon2", "pg", "pg-boss"],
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
