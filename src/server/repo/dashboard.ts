import { localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import type { Tenant } from "../tenants";
import { listAppointments } from "./appointments";
import { businessHours, listProfessionals, listServices } from "./catalog";
import { listCustomers } from "./customers";

/** Dados da tela Início do painel. */
export async function loadDashboard(tenant: Tenant, now = new Date()) {
  const tz = tenant.timezone;
  const start = zonedDateTimeToUtc(localDateKey(now, tz), 0, tz);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const [today, upcoming, services, professionals, customers, hours] = await Promise.all([
    listAppointments(tenant.id, { from: start, to: end }),
    listAppointments(tenant.id, { from: now, to: new Date(now.getTime() + 60 * 864e5) }),
    listServices(tenant.id),
    listProfessionals(tenant.id),
    listCustomers(tenant.id, { limit: 500 }),
    businessHours(tenant.id),
  ]);
  // Primeiros passos (RF-35): o que falta para a agenda ficar pronta para divulgar.
  const onboarding = [
    { key: "services", done: services.some((s) => s.active), href: "/app/servicos" },
    { key: "hours", done: hours.some((h) => h.start !== null), href: "/app/equipe" },
    { key: "look", done: !!tenant.logoUrl && !!tenant.whatsapp, href: "/app/configuracoes" },
    { key: "share", done: upcoming.some((a) => a.origin === "online"), href: "/app/configuracoes" },
  ] as const;
  return {
    now,
    today: today.filter((a) => a.status !== "cancelled"),
    upcomingCount: upcoming.filter((a) => a.status !== "cancelled").length,
    services,
    professionals,
    customerCount: customers.length,
    onboarding,
  };
}
