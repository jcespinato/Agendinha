import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { platformDb, withTenant } from "@/db/client";
import { aiCommands, appointmentItems, appointmentProducts, coupons, customerPackages, expenses, galleryPhotos, loyaltyRedemptions, payments, products, promotions, reviews, appointments, automations, customers, media, messages, waitlist, whatsappConnections, professionalServices, professionals, serviceCategories, services, timeOff, users, workingHours } from "@/db/schema";
import { hashPassword } from "@/server/auth/password";
import { SESSION_COOKIE, createSession } from "@/server/auth/session";
import { AUTOMATIONS } from "@/server/messaging";
import { createTenant } from "@/server/tenants";

export type TenantFixture = {
  tenantId: string;
  slug: string;
  userId: string;
  cookie: string;
  professionalId: string;
  serviceId: string;
  customerId: string;
  appointmentId: string;
};

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}${randomUUID().slice(0, 4)}`;

/** Cria um negócio completo (dono logado, profissional, serviço, cliente, agendamento). */
export async function createTenantFixture(label: string): Promise<TenantFixture> {
  const id = uniq();
  const slug = `${label}-${id}`.slice(0, 30).replace(/-+$/, "");
  const [user] = await platformDb()
    .insert(users)
    .values({ name: `Dono ${label}`, email: `${id}@teste.dev`, passwordHash: await hashPassword("senha12345") })
    .returning();
  const tenant = await createTenant({ name: `Negócio ${label}`, slug, ownerUserId: user.id });
  const { token } = await createSession(user.id, { activeTenantId: tenant.id });

  const data = await withTenant(tenant.id, async (tx) => {
    const [pro] = await tx.select().from(professionals).where(eq(professionals.userId, user.id));
    await tx.insert(workingHours).values({ tenantId: tenant.id, professionalId: pro.id, weekday: 1, startMinute: 540, endMinute: 1080 });
    await tx.insert(timeOff).values({
      tenantId: tenant.id,
      professionalId: pro.id,
      startsAt: new Date("2030-01-01T12:00:00Z"),
      endsAt: new Date("2030-01-01T13:00:00Z"),
      reason: "Almoço",
    });
    const [cat] = await tx.insert(serviceCategories).values({ tenantId: tenant.id, name: "Cabelo" }).returning();
    const [svc] = await tx
      .insert(services)
      .values({ tenantId: tenant.id, categoryId: cat.id, name: `Corte ${label}`, durationMinutes: 30, priceCents: 5000 })
      .returning();
    await tx.insert(professionalServices).values({ tenantId: tenant.id, professionalId: pro.id, serviceId: svc.id });
    const [cust] = await tx
      .insert(customers)
      .values({ tenantId: tenant.id, name: `Cliente ${label}`, phone: `+55119${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` })
      .returning();
    const startsAt = new Date(Date.now() + 2 * 864e5);
    const [appt] = await tx
      .insert(appointments)
      .values({
        tenantId: tenant.id,
        customerId: cust.id,
        professionalId: pro.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        blockEndsAt: new Date(startsAt.getTime() + 30 * 60_000),
        totalCents: 5000,
      })
      .returning();
    await tx.insert(appointmentItems).values({
      tenantId: tenant.id,
      appointmentId: appt.id,
      serviceId: svc.id,
      name: svc.name,
      priceCents: 5000,
      durationMinutes: 30,
    });
    await tx.insert(media).values({ tenantId: tenant.id, contentType: "image/webp", width: 1, height: 1, sizeBytes: 1, data: Buffer.from([0]) });
    await tx.insert(whatsappConnections).values({ tenantId: tenant.id, instanceName: `t-${id}`, webhookSecretHash: `h-${id}` });
    await tx.insert(messages).values({ tenantId: tenant.id, toPhone: cust.phone, kind: "test", body: "oi", status: "sent", customerId: cust.id });
    await tx.insert(automations).values({ tenantId: tenant.id, kind: "test", template: "oi" });
    await tx.insert(waitlist).values({ tenantId: tenant.id, customerId: cust.id, date: "2030-01-07", serviceIds: [svc.id] });
    await tx.insert(aiCommands).values({ tenantId: tenant.id, tool: "test", args: {} });
    const [prod] = await tx.insert(products).values({ tenantId: tenant.id, name: `Pomada ${label}`, priceCents: 3000, stock: 5 }).returning();
    await tx.insert(appointmentProducts).values({ tenantId: tenant.id, appointmentId: appt.id, productId: prod.id, name: prod.name, unitPriceCents: 3000 });
    await tx.insert(payments).values({ tenantId: tenant.id, appointmentId: appt.id, amountCents: 1000, method: "pix" });
    await tx.insert(expenses).values({ tenantId: tenant.id, description: "Aluguel", amountCents: 1000, spentOn: "2030-01-01" });
    await tx.insert(loyaltyRedemptions).values({ tenantId: tenant.id, customerId: cust.id });
    await tx.insert(customerPackages).values({ tenantId: tenant.id, customerId: cust.id, name: "4 cortes", sessionsTotal: 4 });
    await tx.insert(reviews).values({ tenantId: tenant.id, appointmentId: appt.id, customerId: cust.id, tokenHash: `rv-${id}` });
    await tx.insert(galleryPhotos).values({ tenantId: tenant.id, url: "/x.webp" });
    await tx.insert(coupons).values({ tenantId: tenant.id, code: `FX${label.toUpperCase().replace(/[^A-Z0-9]/g, "")}`, percent: 10 });
    await tx.insert(promotions).values({ tenantId: tenant.id, weekday: 3, startMinute: 540, endMinute: 600, percent: 10 });
    return { professionalId: pro.id, serviceId: svc.id, customerId: cust.id, appointmentId: appt.id };
  });

  return {
    tenantId: tenant.id,
    slug: tenant.slug,
    userId: user.id,
    cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    ...data,
  };
}

/** Liga todas as automações do negócio de teste (no sistema, só 3 vêm ligadas por padrão). */
export async function enableAllAutomations(tenantId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .insert(automations)
      .values(Object.entries(AUTOMATIONS).map(([kind, def]) => ({ tenantId, kind, enabled: true, template: def.template, config: def.config })))
      .onConflictDoUpdate({ target: [automations.tenantId, automations.kind], set: { enabled: true } }),
  );
}
