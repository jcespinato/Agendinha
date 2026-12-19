import { loadPublicPage } from "@/server/public-page";
import { appManifest } from "@/lib/app-manifest";

/** Manifesto PWA por negócio (RNF-04): o cliente instala a agenda do estabelecimento na tela inicial. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const data = await loadPublicPage((await ctx.params).slug);
  if (data.kind !== "page") return new Response("Not found", { status: 404 });
  const { tenant } = data;
  return appManifest({ id: `/${tenant.slug}`, name: tenant.name, start: `/${tenant.slug}`, scope: `/${tenant.slug}`, slug: tenant.slug, color: tenant.primaryColor, version: tenant.logoUrl });
}
