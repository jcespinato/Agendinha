/**
 * Cadastro de empreendimentos pelo dono da plataforma (/admin): negócio, dono, logo,
 * serviços com preço, duração e foto. Tudo que é dado do negócio passa por withTenant (RLS).
 */
import { and, asc, eq, isNull } from "drizzle-orm";
import { platformDb, withTenant, type Tx } from "@/db/client";
import { professionalServices, professionals, serviceCategories, services, tenants, users, workingHours } from "@/db/schema";
import { hashPassword } from "./auth/password";
import { audit } from "./audit";
import { isEmptyFile, storeImage } from "./media";
import { SlugError, createTenant, getTenantById, type Tenant } from "./tenants";

export type ServiceInput = {
  name: string;
  category?: string | null;
  description?: string | null;
  durationMinutes: number;
  priceCents: number;
  photo?: File | null;
  /** Nulo = segue a jornada; lista = só nesses dias e faixas. */
  hours?: { weekday: number; start: number; end: number }[] | null;
};

export type BusinessProfile = {
  name: string;
  whatsapp?: string | null;
  primaryColor?: string;
  about?: string | null;
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  instagram?: string | null;
};

/** Profissional cadastrado junto com o negócio: nome e jornada (dia, início, fim em minutos). */
export type ProfessionalInput = { name: string; hours: Array<[number, number, number]>; photo?: File | null };

export type CreateBusinessInput = BusinessProfile & {
  slug: string;
  /** O dono também atende (com a jornada padrão). Padrão: sim. */
  ownerWorks?: boolean;
  professionals?: ProfessionalInput[];
  owner: { name: string; email: string; password?: string | null };
  logo?: File | null;
  services: ServiceInput[];
};

export class OwnerPasswordRequired extends Error {}

/** Jornada inicial do dono (editável depois): seg–sex 9h–12h e 13h–18h, sáb 9h–13h. */
const DEFAULT_HOURS: Array<[number, number, number]> = [
  ...[1, 2, 3, 4, 5].flatMap((d) => [
    [d, 540, 720] as [number, number, number],
    [d, 780, 1080] as [number, number, number],
  ]),
  [6, 540, 780],
];

async function categoryId(tx: Tx, tenantId: string, name: string | null | undefined, cache: Map<string, string>) {
  const clean = name?.trim();
  if (!clean) return null;
  const key = clean.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  const existing = await tx
    .select({ id: serviceCategories.id, name: serviceCategories.name })
    .from(serviceCategories)
    .where(isNull(serviceCategories.deletedAt));
  const found = existing.find((c) => c.name.toLowerCase() === key);
  if (found) {
    cache.set(key, found.id);
    return found.id;
  }
  const [row] = await tx
    .insert(serviceCategories)
    .values({ tenantId, name: clean, sortOrder: existing.length })
    .returning({ id: serviceCategories.id });
  cache.set(key, row.id);
  return row.id;
}

async function insertService(tx: Tx, tenantId: string, svc: ServiceInput, sortOrder: number, cache: Map<string, string>) {
  const photoUrl = svc.photo && !isEmptyFile(svc.photo) ? await storeImage(tx, tenantId, svc.photo, "service") : null;
  const [row] = await tx
    .insert(services)
    .values({
      tenantId,
      categoryId: await categoryId(tx, tenantId, svc.category, cache),
      name: svc.name.trim(),
      description: svc.description?.trim() || null,
      durationMinutes: svc.durationMinutes,
      priceCents: svc.priceCents,
      photoUrl,
      hours: svc.hours?.length ? svc.hours : null,
      sortOrder,
    })
    .returning();
  // Todo profissional ativo faz o serviço novo (ajustável depois na equipe).
  const pros = await tx.select({ id: professionals.id }).from(professionals).where(isNull(professionals.deletedAt));
  if (pros.length) {
    await tx.insert(professionalServices).values(pros.map((p) => ({ tenantId, professionalId: p.id, serviceId: row.id })));
  }
  return row;
}

export async function createBusiness(input: CreateBusinessInput, actorUserId: string): Promise<Tenant> {
  const db = platformDb();
  const email = input.owner.email.trim().toLowerCase();
  let [owner] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  let createdOwner = false;
  if (!owner) {
    if (!input.owner.password || input.owner.password.length < 8) throw new OwnerPasswordRequired();
    [owner] = await db
      .insert(users)
      .values({ name: input.owner.name.trim(), email, phone: input.whatsapp ?? null, passwordHash: await hashPassword(input.owner.password), mustChangePassword: true })
      .returning();
    createdOwner = true;
  }

  let tenant: Tenant;
  try {
    tenant = await createTenant({
      name: input.name,
      slug: input.slug,
      ownerUserId: owner.id,
      phone: input.whatsapp ?? null,
      actor: { userId: actorUserId, origin: "admin" },
    });
  } catch (err) {
    if (createdOwner) await db.delete(users).where(eq(users.id, owner.id));
    throw err;
  }

  try {
    await withTenant(tenant.id, async (tx) => {
      const logoUrl = input.logo && !isEmptyFile(input.logo) ? await storeImage(tx, tenant.id, input.logo, "logo") : null;
      const [pro] = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.userId, owner.id));
      if (input.ownerWorks === false) {
        // O dono só administra: some da agenda do cliente.
        await tx.update(professionals).set({ active: false }).where(eq(professionals.id, pro.id));
      } else {
        await tx.insert(workingHours).values(
          DEFAULT_HOURS.map(([weekday, startMinute, endMinute]) => ({ tenantId: tenant.id, professionalId: pro.id, weekday, startMinute, endMinute })),
        );
      }
      // Demais profissionais (manicures, barbeiros…), cada um com a própria jornada.
      for (const [i, p] of (input.professionals ?? []).entries()) {
        const photoUrl = p.photo && !isEmptyFile(p.photo) ? await storeImage(tx, tenant.id, p.photo, "logo") : null;
        const [row] = await tx
          .insert(professionals)
          .values({ tenantId: tenant.id, name: p.name.trim(), sortOrder: i + 1, photoUrl })
          .returning({ id: professionals.id });
        if (p.hours.length) {
          await tx.insert(workingHours).values(p.hours.map(([weekday, startMinute, endMinute]) => ({ tenantId: tenant.id, professionalId: row.id, weekday, startMinute, endMinute })));
        }
      }
      const cache = new Map<string, string>();
      for (const [i, svc] of input.services.entries()) await insertService(tx, tenant.id, svc, i, cache);
      await db
        .update(tenants)
        .set({
          primaryColor: input.primaryColor ?? tenant.primaryColor,
          about: input.about ?? null,
          addressLine: input.addressLine ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          instagram: input.instagram ?? null,
          email,
          logoUrl,
        })
        .where(eq(tenants.id, tenant.id));
      await audit(tx, {
        tenantId: tenant.id,
        userId: actorUserId,
        origin: "admin",
        action: "business.setup",
        entity: "tenant",
        entityId: tenant.id,
        after: { services: input.services.length },
      });
    });
  } catch (err) {
    // Falhou no meio (ex.: foto inválida): desfaz o negócio para poder tentar de novo com o mesmo endereço.
    await db.delete(tenants).where(eq(tenants.id, tenant.id));
    if (createdOwner) await db.delete(users).where(eq(users.id, owner.id));
    throw err;
  }
  return (await getTenantById(tenant.id))!;
}

export async function updateBusinessProfile(tenantId: string, profile: BusinessProfile, logo: File | null, actorUserId: string) {
  const current = await getTenantById(tenantId);
  if (!current) throw new Error("Negócio não encontrado");
  await withTenant(tenantId, async (tx) => {
    const logoUrl = logo && !isEmptyFile(logo) ? await storeImage(tx, tenantId, logo, "logo") : current.logoUrl;
    const patch = {
      name: profile.name.trim(),
      whatsapp: profile.whatsapp ?? null,
      phone: profile.whatsapp ?? current.phone,
      primaryColor: profile.primaryColor ?? current.primaryColor,
      about: profile.about ?? null,
      addressLine: profile.addressLine ?? null,
      city: profile.city ?? null,
      state: profile.state ?? null,
      instagram: profile.instagram ?? null,
      logoUrl,
    };
    await platformDb().update(tenants).set(patch).where(eq(tenants.id, tenantId));
    await audit(tx, { tenantId, userId: actorUserId, origin: "admin", action: "business.update", entity: "tenant", entityId: tenantId, after: { ...patch, logoUrl: undefined } });
  });
}

export type AppearanceInput = { primaryColor: string; font: string; logo: File | null; cover: File | null; removeCover: boolean; background?: string; backgroundPhoto?: File | null };

/** Cara da página do negócio: cor, fonte dos títulos, foto (logo) e capa. Sem arquivo novo, mantém o atual. */
export async function updateAppearance(tenantId: string, input: AppearanceInput, actorUserId: string) {
  const current = await getTenantById(tenantId);
  if (!current) throw new Error("Negócio não encontrado");
  await withTenant(tenantId, async (tx) => {
    const logoUrl = input.logo && !isEmptyFile(input.logo) ? await storeImage(tx, tenantId, input.logo, "logo") : current.logoUrl;
    const coverUrl = input.cover && !isEmptyFile(input.cover) ? await storeImage(tx, tenantId, input.cover, "cover") : input.removeCover ? null : current.coverUrl;
    const backgroundUrl = input.backgroundPhoto && !isEmptyFile(input.backgroundPhoto) ? await storeImage(tx, tenantId, input.backgroundPhoto, "cover") : current.backgroundUrl;
    // "Sua foto" sem foto nenhuma volta para o fundo liso.
    const background = input.background === "foto" && !backgroundUrl ? "liso" : (input.background ?? current.background);
    const patch = { primaryColor: input.primaryColor, font: input.font, logoUrl, coverUrl, background, backgroundUrl };
    await platformDb().update(tenants).set(patch).where(eq(tenants.id, tenantId));
    await audit(tx, { tenantId, userId: actorUserId, action: "business.appearance", entity: "tenant", entityId: tenantId, after: { primaryColor: patch.primaryColor, font: patch.font, background, logo: logoUrl !== current.logoUrl, cover: coverUrl !== current.coverUrl } });
  });
}

export async function addService(tenantId: string, svc: ServiceInput, actorUserId: string) {
  return withTenant(tenantId, async (tx) => {
    const count = (await tx.select({ id: services.id }).from(services).where(isNull(services.deletedAt))).length;
    const row = await insertService(tx, tenantId, svc, count, new Map());
    await audit(tx, { tenantId, userId: actorUserId, origin: "admin", action: "service.create", entity: "service", entityId: row.id, after: { name: row.name, priceCents: row.priceCents } });
    return row;
  });
}

export async function updateService(
  tenantId: string,
  serviceId: string,
  svc: ServiceInput & { active: boolean },
  actorUserId: string,
) {
  return withTenant(tenantId, async (tx) => {
    const [before] = await tx.select().from(services).where(and(eq(services.id, serviceId), isNull(services.deletedAt)));
    if (!before) return null;
    const photoUrl = svc.photo && !isEmptyFile(svc.photo) ? await storeImage(tx, tenantId, svc.photo, "service") : before.photoUrl;
    const [after] = await tx
      .update(services)
      .set({
        name: svc.name.trim(),
        description: svc.description?.trim() || null,
        categoryId: await categoryId(tx, tenantId, svc.category, new Map()),
        durationMinutes: svc.durationMinutes,
        priceCents: svc.priceCents,
        active: svc.active,
        photoUrl,
        hours: svc.hours?.length ? svc.hours : null,
      })
      .where(eq(services.id, serviceId))
      .returning();
    await audit(tx, {
      tenantId,
      userId: actorUserId,
      origin: "admin",
      action: "service.update",
      entity: "service",
      entityId: serviceId,
      before: { name: before.name, priceCents: before.priceCents, durationMinutes: before.durationMinutes, active: before.active },
      after: { name: after.name, priceCents: after.priceCents, durationMinutes: after.durationMinutes, active: after.active },
    });
    return after;
  });
}

/** Exclusão lógica: agendamentos antigos continuam com o nome do serviço. */
export async function removeService(tenantId: string, serviceId: string, actorUserId: string) {
  return withTenant(tenantId, async (tx) => {
    const res = await tx
      .update(services)
      .set({ deletedAt: new Date(), active: false })
      .where(and(eq(services.id, serviceId), isNull(services.deletedAt)))
      .returning({ id: services.id, name: services.name });
    if (res[0]) {
      await audit(tx, { tenantId, userId: actorUserId, origin: "admin", action: "service.delete", entity: "service", entityId: serviceId, before: { name: res[0].name } });
    }
    return res.length > 0;
  });
}

export async function getBusinessForAdmin(tenantId: string) {
  const tenant = await getTenantById(tenantId);
  if (!tenant) return null;
  const data = await withTenant(tenantId, async (tx) => {
    const cats = await tx.select().from(serviceCategories).where(isNull(serviceCategories.deletedAt)).orderBy(asc(serviceCategories.sortOrder));
    const svc = await tx.select().from(services).where(isNull(services.deletedAt)).orderBy(asc(services.sortOrder), asc(services.name));
    return { categories: cats, services: svc.map((s) => ({ ...s, category: cats.find((c) => c.id === s.categoryId)?.name ?? null })) };
  });
  return { tenant, ...data };
}

export { SlugError };
