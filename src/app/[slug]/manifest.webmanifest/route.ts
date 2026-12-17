import { loadPublicPage } from "@/server/public-page";

/** Manifesto PWA por negócio (RNF-04): o cliente instala a agenda do estabelecimento na tela inicial. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const data = await loadPublicPage((await ctx.params).slug);
  if (data.kind !== "page") return new Response("Not found", { status: 404 });
  const { tenant } = data;
  const icon = tenant.logoUrl ?? "/icon-512.png";
  return Response.json(
    {
      name: tenant.name,
      short_name: tenant.name.slice(0, 12),
      start_url: `/${tenant.slug}`,
      scope: `/${tenant.slug}`,
      display: "standalone",
      background_color: "#f5f6fa",
      theme_color: tenant.primaryColor,
      lang: "pt-BR",
      icons: [
        { src: icon, sizes: "512x512", type: tenant.logoUrl ? "image/webp" : "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=300" } },
  );
}
