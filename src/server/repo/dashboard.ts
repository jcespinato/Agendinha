import { localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import type { Tenant } from "../tenants";
import { listAppointments } from "./appointments";
import { listProfessionals, listServices } from "./catalog";
import { listCustomers } from "./customers";

/** Dados da tela Início do painel. */
export async function loadDashboard(tenant: Tenant, now = new Date()) {
  const tz = tenant.timezone;
  const start = zonedDateTimeToUtc(localDateKey(now, tz), 0, tz);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const [today, upcoming, services, professionals, customers] = await Promise.all([
    listAppointments(tenant.id, { from: start, to: end }),
    listAppointments(tenant.id, { from: now, to: new Date(now.getTime() + 60 * 864e5) }),
    listServices(tenant.id),
    listProfessionals(tenant.id),
    listCustomers(tenant.id, { limit: 500 }),
  ]);
  return {
    now,
    today: today.filter((a) => a.status !== "cancelled"),
    upcomingCount: upcoming.filter((a) => a.status !== "cancelled").length,
    services,
    professionals,
    customerCount: customers.length,
  };
}
