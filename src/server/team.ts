import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { platformDb, withTenant } from "@/db/client";
import { memberships, professionals, professionalServices, users, workingHours } from "@/db/schema";
import { audit } from "./audit";
import { isEmptyFile, storeImage } from "./media";
import { hashPassword } from "./auth/password";

/** Equipe (RF-19): profissionais, jornada com pausas, serviços que fazem, comissão e acesso. */

export type DayHours = { weekday: number; intervals: { start: number; end: number }[] };

export async function listTeam(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const pros = await tx
      .select()
      .from(professionals)
      .where(isNull(professionals.deletedAt))
      .orderBy(asc(professionals.sortOrder), asc(professionals.name));
    const hours = await tx
      .select({ professionalId: workingHours.professionalId, weekday: workingHours.weekday, start: workingHours.startMinute, end: workingHours.endMinute })
      .from(workingHours)
      .where(isNull(workingHours.deletedAt));
    const links = await tx.select({ professionalId: professionalServices.professionalId, serviceId: professionalServices.serviceId }).from(professionalServices);
    const userIds = pros.map((p) => p.userId).filter((x): x is string => !!x);
    const accounts = userIds.length ? await platformDb().select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, userIds)) : [];
    return pros.map((p) => ({
      id: p.id,
      name: p.name,
      photoUrl: p.photoUrl,
      active: p.active,
      commissionBps: p.commissionBps,
      email: accounts.find((a) => a.id === p.userId)?.email ?? null,
      serviceIds: links.filter((l) => l.professionalId === p.id).map((l) => l.serviceId),
      hours: Array.from({ length: 7 }, (_, wd) => ({
        weekday: wd,
        intervals: hours
          .filter((h) => h.professionalId === p.id && h.weekday === wd)
          .map((h) => ({ start: h.start, end: h.end }))
          .sort((a, b) => a.start - b.start),
      })),
    }));
  });
}

export class TeamError extends Error {
  constructor(public readonly code: "invalid_hours" | "password_required" | "not_found") {
    super(code);
  }
}

export function validateHours(days: DayHours[]) {
  for (const d of days) {
    const sorted = [...d.intervals].sort((a, b) => a.start - b.start);
    for (let i = 0; i < sorted.length; i++) {
      const iv = sorted[i];
      if (iv.start < 0 || iv.end > 1440 || iv.end <= iv.start) throw new TeamError("invalid_hours");
      if (i > 0 && sorted[i - 1].end > iv.start) throw new TeamError("invalid_hours");
    }
  }
}

export type ProfessionalInput = {
  id?: string | null;
  name: string;
  active: boolean;
  commissionBps: number;
  serviceIds: string[];
  hours: DayHours[];
  /** Foto nova (opcional); sem arquivo, mantém a atual. */
  photo?: File | null;
};

export async function saveProfessional(tenantId: string, input: ProfessionalInput, actorUserId: string) {
  validateHours(input.hours);
  const { photo, ...data } = input;
  return withTenant(tenantId, async (tx) => {
    const photoUrl = photo && !isEmptyFile(photo) ? await storeImage(tx, tenantId, photo, "logo") : undefined;
    let id = input.id ?? null;
    if (id) {
      const [row] = await tx
        .update(professionals)
        .set({ name: input.name, active: input.active, commissionBps: input.commissionBps, ...(photoUrl ? { photoUrl } : {}) })
        .where(and(eq(professionals.id, id), isNull(professionals.deletedAt)))
        .returning({ id: professionals.id });
      if (!row) throw new TeamError("not_found");
    } else {
      const [row] = await tx
        .insert(professionals)
        .values({ tenantId, name: input.name, active: input.active, commissionBps: input.commissionBps, photoUrl: photoUrl ?? null })
        .returning({ id: professionals.id });
      id = row.id;
    }
    await tx.delete(workingHours).where(eq(workingHours.professionalId, id));
    const rows = input.hours.flatMap((d) => d.intervals.map((iv) => ({ tenantId, professionalId: id!, weekday: d.weekday, startMinute: iv.start, endMinute: iv.end })));
    if (rows.length) await tx.insert(workingHours).values(rows);
    await tx.delete(professionalServices).where(eq(professionalServices.professionalId, id));
    if (input.serviceIds.length) {
      await tx.insert(professionalServices).values(input.serviceIds.map((serviceId) => ({ tenantId, professionalId: id!, serviceId })));
    }
    await audit(tx, { tenantId, userId: actorUserId, action: input.id ? "professional.update" : "professional.create", entity: "professional", entityId: id, after: { ...data, photoUrl } });
    return id;
  });
}

export async function removeProfessional(tenantId: string, id: string, actorUserId: string) {
  await withTenant(tenantId, async (tx) => {
    await tx.update(professionals).set({ deletedAt: new Date(), active: false }).where(eq(professionals.id, id));
    await audit(tx, { tenantId, userId: actorUserId, action: "professional.delete", entity: "professional", entityId: id });
  });
}

/** Dá acesso ao painel para o profissional (vê a própria agenda). Reaproveita a conta se o e-mail existir. */
export async function grantAccess(tenantId: string, professionalId: string, email: string, password: string | null, actorUserId: string) {
  const db = platformDb();
  const normalized = email.trim().toLowerCase();
  let [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalized)).limit(1);
  const pro = await withTenant(tenantId, async (tx) => {
    const [p] = await tx.select({ id: professionals.id, name: professionals.name }).from(professionals).where(eq(professionals.id, professionalId));
    return p;
  });
  if (!pro) throw new TeamError("not_found");
  if (!user) {
    if (!password || password.length < 8) throw new TeamError("password_required");
    [user] = await db.insert(users).values({ name: pro.name, email: normalized, passwordHash: await hashPassword(password), mustChangePassword: true }).returning({ id: users.id });
  }
  await withTenant(tenantId, async (tx) => {
    await tx.insert(memberships).values({ tenantId, userId: user.id, role: "professional" }).onConflictDoNothing();
    await tx.update(professionals).set({ userId: user.id }).where(eq(professionals.id, professionalId));
    await audit(tx, { tenantId, userId: actorUserId, action: "professional.access", entity: "professional", entityId: professionalId, after: { email: normalized } });
  });
}
