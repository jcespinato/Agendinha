import { appManifest } from "@/lib/app-manifest";
import { resolveSlug } from "@/server/tenants";

/**
 * Manifesto do painel do empreendedor: instala o /app no celular com a foto e o nome do negócio.
 * Fica sob /<slug> porque o celular baixa o manifesto sem o cookie de login.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const res = await resolveSlug((await ctx.params).slug);
  if (res.kind !== "tenant") return new Response("Not found", { status: 404 });
  const { tenant } = res;
  return appManifest({ id: "/app", name: tenant.name, start: "/app", scope: "/app", slug: tenant.slug, color: tenant.primaryColor, version: tenant.logoUrl });
}
