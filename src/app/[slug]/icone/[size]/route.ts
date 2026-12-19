import { isIconSize, renderAppIcon } from "@/server/app-icon";
import { resolveSlug } from "@/server/tenants";

/** Ícone do app do negócio: /<slug>/icone/512 (adicione ?m=1 para a versão com margem do Android). */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string; size: string }> }) {
  const { slug, size } = await ctx.params;
  const n = Number(size);
  const res = await resolveSlug(slug);
  if (res.kind !== "tenant" || !isIconSize(n)) return new Response("Not found", { status: 404 });
  const { tenant } = res;
  const png = await renderAppIcon({
    tenantId: tenant.id,
    name: tenant.name,
    color: tenant.primaryColor,
    logoUrl: tenant.logoUrl,
    size: n,
    maskable: new URL(req.url).searchParams.has("m"),
  });
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" },
  });
}
