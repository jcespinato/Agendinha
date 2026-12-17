import type { MetadataRoute } from "next";

// Lê APP_URL na hora da requisição (a imagem é construída sem o domínio final).
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL || "http://localhost:3000";
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/admin", "/api/", "/login"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
