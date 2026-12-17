import { and, asc, eq, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals, professionalServices, serviceCategories, services, workingHours } from "@/db/schema";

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

/** Horário de funcionamento por dia da semana (união da jornada da equipe ativa), em minutos locais. */
export async function businessHours(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({ weekday: workingHours.weekday, start: workingHours.startMinute, end: workingHours.endMinute })
      .from(workingHours)
      .innerJoin(professionals, eq(professionals.id, workingHours.professionalId))
      .where(and(isNull(workingHours.deletedAt), eq(professionals.active, true), isNull(professionals.deletedAt)));
    return Array.from({ length: 7 }, (_, wd) => {
      const day = rows.filter((r) => r.weekday === wd);
      return day.length
        ? { weekday: wd, start: Math.min(...day.map((d) => d.start)), end: Math.max(...day.map((d) => d.end)), intervals: mergeIntervals(day) }
        : { weekday: wd, start: null, end: null, intervals: [] };
    });
  });
}

/** Jornada de cada profissional ativo por dia da semana (para mostrar ao cliente ao tocar na foto). */
export async function professionalHours(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({ pro: workingHours.professionalId, weekday: workingHours.weekday, start: workingHours.startMinute, end: workingHours.endMinute })
      .from(workingHours)
      .where(isNull(workingHours.deletedAt));
    const out: Record<string, { weekday: number; intervals: { start: number; end: number }[] }[]> = {};
    for (const r of rows) {
      const days = (out[r.pro] ??= Array.from({ length: 7 }, (_, wd) => ({ weekday: wd, intervals: [] as { start: number; end: number }[] })));
      days[r.weekday].intervals.push({ start: r.start, end: r.end });
    }
    for (const days of Object.values(out)) for (const d of days) d.intervals = mergeIntervals(d.intervals);
    return out;
  });
}

/** Junta intervalos sobrepostos ou encostados (jornadas de vários profissionais no mesmo dia). */
export function mergeIntervals(list: { start: number; end: number }[]) {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: { start: number; end: number }[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ start: iv.start, end: iv.end });
  }
  return out;
}
