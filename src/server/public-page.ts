import { cache } from "react";
import { businessHours, listProfessionals, professionalHours, listServices } from "./repo/catalog";
import { resolveSlug } from "./tenants";

/** Dados da página pública (memorizados por requisição para metadata + página). */
export const loadPublicPage = cache(async (slug: string) => {
  const res = await resolveSlug(slug);
  if (res.kind !== "tenant") return res;
  const tenant = res.tenant;
  if (tenant.status === "suspended" || tenant.deletionRequestedAt) return { kind: "unavailable" as const, tenant };
  const [services, professionals, hours, proHours] = await Promise.all([
    listServices(tenant.id, { onlyActive: true }),
    listProfessionals(tenant.id, { onlyActive: true }),
    businessHours(tenant.id),
    professionalHours(tenant.id),
  ]);
  return { kind: "page" as const, tenant, services, professionals, hours, proHours };
});
