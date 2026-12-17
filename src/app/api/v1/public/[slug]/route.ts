import { NextResponse } from "next/server";
import { ApiError, handler } from "@/server/api";
import { listProfessionals, listServices } from "@/server/repo/catalog";
import { resolveSlug } from "@/server/tenants";

/** GET /api/v1/public/{slug}: dados públicos do negócio, serviços e equipe. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const res = await resolveSlug(slug);
  if (res.kind === "redirect") {
    return NextResponse.json({ redirect: res.slug }, { status: 301, headers: { Location: `/api/v1/public/${res.slug}` } });
  }
  if (res.kind === "not_found") throw new ApiError(404, "not_found", "Negócio não encontrado.");
  const t = res.tenant;
  if (t.status === "suspended") throw new ApiError(410, "unavailable", "Página indisponível.");
  const [svc, pros] = await Promise.all([
    listServices(t.id, { onlyActive: true }),
    listProfessionals(t.id, { onlyActive: true }),
  ]);
  return NextResponse.json({
    business: {
      slug: t.slug,
      name: t.name,
      about: t.about,
      logoUrl: t.logoUrl,
      coverUrl: t.coverUrl,
      primaryColor: t.primaryColor,
      timezone: t.timezone,
      whatsapp: t.whatsapp,
      address: { line: t.addressLine, city: t.city, state: t.state, postalCode: t.postalCode },
      instagram: t.instagram,
    },
    services: svc.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      photoUrl: s.photoUrl,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
      category: s.categoryName,
    })),
    professionals: pros.map((p) => ({ id: p.id, name: p.name, photoUrl: p.photoUrl, serviceIds: p.serviceIds })),
  });
});
