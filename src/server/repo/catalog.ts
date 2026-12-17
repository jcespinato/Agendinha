import { and, asc, eq, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals, professionalServices, serviceCategories, services } from "@/db/schema";

export async function listServices(tenantId: string, opts: { onlyActive?: boolean } = {}) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({
        id: services.id,
        name: services.name,
        description: services.description,
        photoUrl: services.photoUrl,
        durationMinutes: services.durationMinutes,
        priceCents: services.priceCents,
        bufferMinutes: services.bufferMinutes,
        active: services.active,
        categoryId: services.categoryId,
        categoryName: serviceCategories.name,
        categoryOrder: serviceCategories.sortOrder,
        sortOrder: services.sortOrder,
      })
      .from(services)
      .leftJoin(serviceCategories, eq(serviceCategories.id, services.categoryId))
      .where(and(isNull(services.deletedAt), opts.onlyActive ? eq(services.active, true) : undefined))
      .orderBy(asc(serviceCategories.sortOrder), asc(services.sortOrder), asc(services.name)),
  );
}

export async function listProfessionals(tenantId: string, opts: { onlyActive?: boolean } = {}) {
  return withTenant(tenantId, async (tx) => {
    const pros = await tx
      .select({
        id: professionals.id,
        name: professionals.name,
        photoUrl: professionals.photoUrl,
        bio: professionals.bio,
        active: professionals.active,
        commissionBps: professionals.commissionBps,
      })
      .from(professionals)
      .where(and(isNull(professionals.deletedAt), opts.onlyActive ? eq(professionals.active, true) : undefined))
      .orderBy(asc(professionals.sortOrder), asc(professionals.name));
    const links = await tx
      .select({ professionalId: professionalServices.professionalId, serviceId: professionalServices.serviceId })
      .from(professionalServices);
    return pros.map((p) => ({
      ...p,
      serviceIds: links.filter((l) => l.professionalId === p.id).map((l) => l.serviceId),
    }));
  });
}
