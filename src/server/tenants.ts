import { and, asc, eq, gt, isNull, ne } from "drizzle-orm";
import { platformDb, withTenant, withUser } from "@/db/client";
import { memberships, professionals, tenantSlugHistory, tenants, users } from "@/db/schema";
import { SLUG_RE, validateSlug, type SlugProblem } from "@/lib/slug";
import { audit } from "./audit";

export type Tenant = typeof tenants.$inferSelect;
export type Role = (typeof memberships.$inferSelect)["role"];

const SLUG_REDIRECT_DAYS = 90;

export type SlugResolution =
  | { kind: "tenant"; tenant: Tenant }
  | { kind: "redirect"; slug: string }
  | { kind: "not_found" };

/** Resolve /<slug> → negócio, ou redirecionamento 301 de um slug antigo (90 dias). */
export async function resolveSlug(slug: string): Promise<SlugResolution> {
  const normalized = slug.toLowerCase();
  if (!SLUG_RE.test(normalized)) return { kind: "not_found" };
  const db = platformDb();
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.slug, normalized), isNull(tenants.deletedAt)))
    .limit(1);
  if (tenant) return { kind: "tenant", tenant };
  const [old] = await db
    .select({ slug: tenants.slug })
    .from(tenantSlugHistory)
    .innerJoin(tenants, eq(tenants.id, tenantSlugHistory.tenantId))
    .where(
      and(eq(tenantSlugHistory.slug, normalized), gt(tenantSlugHistory.expiresAt, new Date()), isNull(tenants.deletedAt)),
    )
    .limit(1);
  if (old) return { kind: "redirect", slug: old.slug };
  return { kind: "not_found" };
}

export async function getTenantById(id: string): Promise<Tenant | null> {
  const [row] = await platformDb()
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, id), isNull(tenants.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Valida formato, reservados e disponibilidade (inclui slugs antigos ainda redirecionando). */
export async function checkSlug(slug: string, ignoreTenantId?: string): Promise<SlugProblem | "taken" | null> {
  const problem = validateSlug(slug);
  if (problem) return problem;
  const res = await resolveSlug(slug);
  if (res.kind === "tenant" && res.tenant.id !== ignoreTenantId) return "taken";
  if (res.kind === "redirect") {
    const owner = await resolveSlug(res.slug);
    if (!(owner.kind === "tenant" && owner.tenant.id === ignoreTenantId)) return "taken";
  }
  return null;
}

export class SlugError extends Error {
  constructor(public readonly problem: SlugProblem | "taken") {
    super(`slug: ${problem}`);
  }
}

type CreateTenantInput = {
  name: string;
  slug: string;
  ownerUserId: string;
  phone?: string | null;
  timezone?: string;
  trialDays?: number;
  actor?: { userId: string; origin: "panel" | "admin" };
};

/** Cria o negócio em teste grátis, o vínculo de dono e o primeiro profissional (o próprio dono). */
export async function createTenant(input: CreateTenantInput): Promise<Tenant> {
  const problem = await checkSlug(input.slug);
  if (problem) throw new SlugError(problem);
  const trialDays = input.trialDays ?? Number(process.env.TRIAL_DAYS || 7);
  const [owner] = await platformDb().select().from(users).where(eq(users.id, input.ownerUserId)).limit(1);
  if (!owner) throw new Error("Dono não encontrado");

  let tenant: Tenant;
  try {
    [tenant] = await platformDb()
      .insert(tenants)
      .values({
        name: input.name.trim(),
        slug: input.slug,
        phone: input.phone ?? null,
        whatsapp: input.phone ?? null,
        timezone: input.timezone ?? (process.env.DEFAULT_TIMEZONE || "America/Sao_Paulo"),
        status: "trial",
        trialEndsAt: new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000),
      })
      .returning();
  } catch (err) {
    if ((err as { cause?: { code?: string } }).cause?.code === "23505" || (err as { code?: string }).code === "23505") {
      throw new SlugError("taken");
    }
    throw err;
  }

  await withTenant(tenant.id, async (tx) => {
    await tx.insert(memberships).values({ tenantId: tenant.id, userId: owner.id, role: "owner" });
    await tx.insert(professionals).values({ tenantId: tenant.id, userId: owner.id, name: owner.name });
    await audit(tx, {
      tenantId: tenant.id,
      userId: input.actor?.userId ?? owner.id,
      origin: input.actor?.origin ?? "panel",
      action: "tenant.create",
      entity: "tenant",
      entityId: tenant.id,
      after: { name: tenant.name, slug: tenant.slug },
    });
  });
  return tenant;
}

/** Troca o slug e guarda o antigo para redirecionar por 90 dias. */
export async function changeSlug(tenantId: string, newSlug: string, actorUserId: string): Promise<void> {
  const problem = await checkSlug(newSlug, tenantId);
  if (problem) throw new SlugError(problem);
  const current = await getTenantById(tenantId);
  if (!current) throw new Error("Negócio não encontrado");
  if (current.slug === newSlug) return;
  const db = platformDb();
  await db.transaction(async (tx) => {
    await tx.delete(tenantSlugHistory).where(eq(tenantSlugHistory.slug, newSlug));
    await tx.insert(tenantSlugHistory).values({
      tenantId,
      slug: current.slug,
      expiresAt: new Date(Date.now() + SLUG_REDIRECT_DAYS * 24 * 60 * 60 * 1000),
    });
    await tx.update(tenants).set({ slug: newSlug }).where(eq(tenants.id, tenantId));
  });
  await withTenant(tenantId, (tx) =>
    audit(tx, {
      tenantId,
      userId: actorUserId,
      action: "tenant.slug_change",
      entity: "tenant",
      entityId: tenantId,
      before: { slug: current.slug },
      after: { slug: newSlug },
    }),
  );
}

export async function setTenantStatus(
  tenantId: string,
  status: Tenant["status"],
  actorUserId: string,
): Promise<void> {
  const current = await getTenantById(tenantId);
  if (!current) throw new Error("Negócio não encontrado");
  await platformDb()
    .update(tenants)
    .set({ status, suspendedAt: status === "suspended" ? new Date() : null })
    .where(eq(tenants.id, tenantId));
  await withTenant(tenantId, (tx) =>
    audit(tx, {
      tenantId,
      userId: actorUserId,
      origin: "admin",
      action: "tenant.status",
      entity: "tenant",
      entityId: tenantId,
      before: { status: current.status },
      after: { status },
    }),
  );
}

export type UserMembership = { tenantId: string; role: Role; name: string; slug: string; status: Tenant["status"] };

/** Negócios aos quais o usuário tem acesso (RLS: só os vínculos do próprio usuário). */
export async function listUserMemberships(userId: string): Promise<UserMembership[]> {
  return withUser(userId, (tx) =>
    tx
      .select({
        tenantId: memberships.tenantId,
        role: memberships.role,
        name: tenants.name,
        slug: tenants.slug,
        status: tenants.status,
      })
      .from(memberships)
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .where(and(eq(memberships.userId, userId), isNull(memberships.deletedAt), isNull(tenants.deletedAt)))
      .orderBy(asc(tenants.name)),
  );
}

export async function listTenants(): Promise<Tenant[]> {
  return platformDb().select().from(tenants).where(isNull(tenants.deletedAt)).orderBy(asc(tenants.createdAt));
}

/** Páginas públicas que podem ir para o sitemap (negócios não excluídos e não suspensos). */
export async function listPublicPages(): Promise<Array<{ slug: string; updatedAt: Date }>> {
  return platformDb()
    .select({ slug: tenants.slug, updatedAt: tenants.updatedAt })
    .from(tenants)
    .where(and(isNull(tenants.deletedAt), ne(tenants.status, "suspended")))
    .orderBy(asc(tenants.slug));
}
