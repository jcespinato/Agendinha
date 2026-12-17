/**
 * Dados de exemplo: dois negócios para testar localmente.
 *   /barbeariajoao  → Barbearia do João (3 profissionais)
 *   /luciaranails   → Lúcia Ra Nails (1 profissional)
 * Roda com o papel da aplicação (RLS ligado), como a aplicação de verdade.
 * Idempotente: apaga e recria os dois negócios a cada execução.
 */
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { closeDb, platformDb, withTenant, type Tx } from "../src/db/client";
import {
  appointmentItems,
  appointments,
  customers,
  coupons,
  expenses,
  payments,
  products,
  promotions,
  reviews,
  professionalServices,
  professionals,
  serviceCategories,
  services,
  tenants,
  timeOff,
  users,
  workingHours,
} from "../src/db/schema";
import { normalizePhone } from "../src/lib/phone";
import { localDateKey, zonedDateTimeToUtc } from "../src/lib/time";
import { hashPassword } from "../src/server/auth/password";
import { createTenant } from "../src/server/tenants";

// PRNG determinístico (mulberry32) para o seed sair sempre igual.
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const H = (h: number, m = 0) => h * 60 + m;

type ServiceSeed = { name: string; category: string; duration: number; price: number; buffer?: number; description?: string; returnAfterDays?: number; hours?: { weekday: number; start: number; end: number }[] };
type ProSeed = {
  name: string;
  commissionPct: number;
  /** weekday → intervalos [início, fim] em minutos */
  hours: Record<number, Array<[number, number]>>;
  services: string[] | "all";
  isOwner?: boolean;
};
type BusinessSeed = {
  slug: string;
  name: string;
  color: string;
  phone: string;
  about: string;
  address: { line: string; city: string; state: string; postalCode: string };
  instagram: string;
  owner: { name: string; email: string };
  categories: string[];
  services: ServiceSeed[];
  pros: ProSeed[];
  customers: Array<[string, string, string | null]>; // nome, telefone, nascimento
  seed: number;
};


const BARBEARIA: BusinessSeed = {
  slug: "barbeariajoao",
  name: "Barbearia do João",
  color: "#1F4E5F",
  phone: "(11) 98123-4567",
  about: "Corte clássico e moderno, barba na navalha e aquele café. Desde 2015 na Vila Mariana.",
  address: { line: "Rua Domingos de Morais, 1234", city: "São Paulo", state: "SP", postalCode: "04010-100" },
  instagram: "barbeariadojoao",
  owner: { name: "João Pereira", email: "joao@barbeariajoao.com.br" },
  categories: ["Cabelo", "Barba", "Química"],
  services: [
    { name: "Corte masculino", category: "Cabelo", duration: 30, price: 4500, description: "Tesoura e máquina, com lavagem.", returnAfterDays: 30 },
    { name: "Corte + barba", category: "Cabelo", duration: 60, price: 7000, description: "O combo da casa.", returnAfterDays: 30 },
    { name: "Corte infantil", category: "Cabelo", duration: 30, price: 3500, returnAfterDays: 45 },
    { name: "Pezinho", category: "Cabelo", duration: 15, price: 1500 },
    { name: "Barba na navalha", category: "Barba", duration: 30, price: 3500, description: "Toalha quente e navalha.", returnAfterDays: 15 },
    { name: "Sobrancelha", category: "Barba", duration: 15, price: 1500 },
    { name: "Platinado", category: "Química", duration: 120, price: 18000, buffer: 15, description: "Descoloração global com matização." },
    { name: "Selagem", category: "Química", duration: 90, price: 12000, buffer: 15 },
  ],
  pros: [
    {
      name: "João Pereira",
      commissionPct: 0,
      isOwner: true,
      hours: Object.fromEntries([2, 3, 4, 5, 6].map((d) => [d, [[H(9), H(12)], [H(13), H(19)]]])),
      services: "all",
    },
    {
      name: "Pedro Alves",
      commissionPct: 40,
      hours: Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [[H(10), H(14)], [H(15), H(20)]]])),
      services: ["Corte masculino", "Corte + barba", "Corte infantil", "Pezinho", "Barba na navalha", "Sobrancelha"],
    },
    {
      name: "Rafael Costa",
      commissionPct: 45,
      hours: { ...Object.fromEntries([3, 4, 5].map((d) => [d, [[H(12), H(21)]]])), 6: [[H(8), H(12)], [H(13), H(17)]] },
      services: ["Corte masculino", "Corte + barba", "Barba na navalha", "Platinado", "Selagem"],
    },
  ],
  customers: [
    ["Carlos Eduardo Santos", "11987650101", "1988-03-14"],
    ["Marcos Oliveira", "11987650102", "1992-12-18"],
    ["Lucas Ferreira", "11987650103", null],
    ["Gabriel Rodrigues", "11987650104", "2001-07-02"],
    ["Thiago Almeida", "11987650105", null],
    ["Bruno Nascimento", "11987650106", "1985-12-20"],
    ["Felipe Carvalho", "11987650107", null],
    ["André Ribeiro", "11987650108", "1979-05-30"],
    ["Rodrigo Gomes", "11987650109", null],
    ["Matheus Martins", "11987650110", "1999-01-11"],
    ["Diego Barbosa", "11987650111", null],
    ["Vinícius Rocha", "11987650112", "1995-09-23"],
    ["Henrique Dias", "11987650113", null],
    ["Leonardo Teixeira", "11987650114", "1990-11-05"],
  ],
  seed: 2015,
};

const LUCIA: BusinessSeed = {
  slug: "luciaranails",
  name: "Lúcia Ra Nails",
  color: "#B4693E",
  phone: "(21) 99876-5432",
  about: "Estúdio de unhas em Botafogo. Esmaltação em gel, alongamento e spa dos pés, com hora marcada.",
  address: { line: "Rua Voluntários da Pátria, 210, sala 304", city: "Rio de Janeiro", state: "RJ", postalCode: "22270-010" },
  instagram: "luciaranails",
  owner: { name: "Lúcia Ramos", email: "lucia@luciaranails.com.br" },
  categories: ["Mãos e pés", "Alongamento"],
  services: [
    { name: "Pé e Mão Tradicional", category: "Mãos e pés", duration: 120, price: 7000, buffer: 15, description: "Cutilagem e esmaltação comum.", returnAfterDays: 21 },
    { name: "Mão", category: "Mãos e pés", duration: 60, price: 3500, buffer: 15, returnAfterDays: 14 },
    { name: "Pé", category: "Mãos e pés", duration: 60, price: 4000, buffer: 15, returnAfterDays: 21 },
    { name: "Esmaltação em gel", category: "Mãos e pés", duration: 60, price: 6000, buffer: 15, returnAfterDays: 21 },
    { name: "Alongamento em gel", category: "Alongamento", duration: 180, price: 18000, buffer: 15, description: "Molde F1, formato à escolha.", returnAfterDays: 21, hours: [2, 3, 4, 5].map((weekday) => ({ weekday, start: H(9), end: H(16) })) },
    { name: "Manutenção de alongamento", category: "Alongamento", duration: 90, price: 10000, buffer: 15, returnAfterDays: 21 },
  ],
  pros: [
    {
      name: "Lúcia Ramos",
      commissionPct: 0,
      isOwner: true,
      hours: Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, d === 6 ? [[H(9), H(14)]] : [[H(9), H(12)], [H(13), H(19)]]])),
      services: "all",
    },
  ],
  customers: [
    ["Juliana Souza", "21998760201", "1993-04-22"],
    ["Fernanda Lima", "21998760202", "1987-12-19"],
    ["Camila Araújo", "21998760203", null],
    ["Patrícia Mendes", "21998760204", "1980-08-15"],
    ["Aline Cardoso", "21998760205", null],
    ["Beatriz Moreira", "21998760206", "1998-12-30"],
    ["Renata Pires", "21998760207", null],
    ["Larissa Freitas", "21998760208", "2000-02-09"],
    ["Mariana Castro", "21998760209", null],
  ],
  seed: 2026,
};

const DEFAULT_PASSWORD = process.env.SEED_PASSWORD || "senha12345";

async function ensureUser(name: string, email: string, opts: { admin?: boolean; password?: string } = {}) {
  const db = platformDb();
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const passwordHash = await hashPassword(opts.password ?? DEFAULT_PASSWORD);
  if (existing) {
    await db.update(users).set({ name, passwordHash, isPlatformAdmin: !!opts.admin }).where(eq(users.id, existing.id));
    return existing.id;
  }
  const [u] = await db
    .insert(users)
    .values({ name, email, passwordHash, isPlatformAdmin: !!opts.admin })
    .returning({ id: users.id });
  return u.id;
}

async function seedBusiness(b: BusinessSeed) {
  const db = platformDb();
  // Recria do zero (apagar o negócio apaga os dados em cascata).
  await db.delete(tenants).where(inArray(tenants.slug, [b.slug]));
  const ownerId = await ensureUser(b.owner.name, b.owner.email);
  const tenant = await createTenant({ name: b.name, slug: b.slug, ownerUserId: ownerId, phone: normalizePhone(b.phone), trialDays: 7 });
  await db
    .update(tenants)
    .set({
      primaryColor: b.color,
      about: b.about,
      addressLine: b.address.line,
      city: b.address.city,
      state: b.address.state,
      postalCode: b.address.postalCode,
      instagram: b.instagram,
      email: b.owner.email,
      pixKey: b.owner.email,
      pixHolder: b.name,
      loyaltyGoal: b.slug === "barbeariajoao" ? 10 : 8,
      loyaltyReward: b.slug === "barbeariajoao" ? "1 corte grátis" : "1 esmaltação grátis",
    })
    .where(eq(tenants.id, tenant.id));
  const tz = tenant.timezone;
  const rand = rng(b.seed);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

  const counts = await withTenant(tenant.id, async (tx: Tx) => {
    // Categorias e serviços
    const catIds = new Map<string, string>();
    for (const [i, name] of b.categories.entries()) {
      const [c] = await tx.insert(serviceCategories).values({ tenantId: tenant.id, name, sortOrder: i }).returning();
      catIds.set(name, c.id);
    }
    const svc = await tx
      .insert(services)
      .values(
        b.services.map((s, i) => ({
          tenantId: tenant.id,
          categoryId: catIds.get(s.category)!,
          name: s.name,
          description: s.description ?? null,
          durationMinutes: s.duration,
          priceCents: s.price,
          bufferMinutes: s.buffer ?? 0,
          returnAfterDays: s.returnAfterDays ?? null,
          hours: s.hours ?? null,
          sortOrder: i,
        })),
      )
      .returning();
    const svcByName = new Map(svc.map((s) => [s.name, s]));

    // Profissionais (o dono já foi criado por createTenant)
    const [ownerPro] = await tx.select().from(professionals).where(eq(professionals.userId, ownerId));
    const pros: Array<{ id: string; seed: ProSeed }> = [];
    for (const [i, p] of b.pros.entries()) {
      let proId: string;
      if (p.isOwner) {
        await tx
          .update(professionals)
          .set({ name: p.name, commissionBps: p.commissionPct * 100, sortOrder: i })
          .where(eq(professionals.id, ownerPro.id));
        proId = ownerPro.id;
      } else {
        const [row] = await tx
          .insert(professionals)
          .values({ tenantId: tenant.id, name: p.name, commissionBps: p.commissionPct * 100, sortOrder: i })
          .returning();
        proId = row.id;
      }
      pros.push({ id: proId, seed: p });
      for (const [weekday, intervals] of Object.entries(p.hours)) {
        for (const [start, end] of intervals) {
          await tx.insert(workingHours).values({ tenantId: tenant.id, professionalId: proId, weekday: Number(weekday), startMinute: start, endMinute: end });
        }
      }
      const names = p.services === "all" ? b.services.map((s) => s.name) : p.services;
      await tx.insert(professionalServices).values(
        names.map((n) => ({ tenantId: tenant.id, professionalId: proId, serviceId: svcByName.get(n)!.id })),
      );
    }

    // Feriado de Natal para o negócio inteiro
    await tx.insert(timeOff).values({
      tenantId: tenant.id,
      professionalId: null,
      kind: "holiday",
      startsAt: zonedDateTimeToUtc("2026-12-25", 0, tz),
      endsAt: zonedDateTimeToUtc("2026-12-26", 0, tz),
      reason: "Natal",
    });

    // Clientes
    const cust = await tx
      .insert(customers)
      .values(
        b.customers.map(([name, phone, birth], i) => ({
          tenantId: tenant.id,
          name,
          phone: normalizePhone(phone)!,
          birthDate: birth,
          messagesConsent: true,
          source: (i % 3 === 0 ? "manual" : "online") as "manual" | "online",
          tags: i === 0 ? ["VIP"] : [],
        })),
      )
      .returning();

    // Agendamentos: 30 dias para trás e 14 para frente, sem sobreposição.
    const now = new Date();
    const todayKey = localDateKey(now, tz);
    const base = zonedDateTimeToUtc(todayKey, 12 * 60, tz);
    let created = 0;
    for (let offset = -30; offset <= 14; offset++) {
      const dayKey = localDateKey(new Date(base.getTime() + offset * 864e5), tz);
      if (dayKey === "2026-12-25") continue;
      const weekday = new Date(`${dayKey}T12:00:00Z`).getUTCDay();
      for (const pro of pros) {
        const intervals = pro.seed.hours[weekday] ?? [];
        const proServices = (pro.seed.services === "all" ? b.services.map((s) => s.name) : pro.seed.services).map((n) => svcByName.get(n)!);
        const fill = offset < 0 ? 0.7 : offset === 0 ? 0.65 : Math.max(0.15, 0.6 - offset * 0.035);
        for (const [start, end] of intervals) {
          let cursor = start;
          while (cursor < end) {
            const s = pick(proServices);
            const total = s.durationMinutes + s.bufferMinutes;
            if (cursor + s.durationMinutes > end) break;
            if (rand() < fill) {
              const startsAt = zonedDateTimeToUtc(dayKey, cursor, tz);
              const endsAt = new Date(startsAt.getTime() + s.durationMinutes * 60_000);
              const blockEndsAt = new Date(startsAt.getTime() + total * 60_000);
              const past = endsAt < now;
              const r = rand();
              const status = past
                ? r < 0.82 ? "completed" : r < 0.9 ? "no_show" : "cancelled"
                : r < 0.06 ? "cancelled" : offset <= 1 && r < 0.3 ? "pending" : "confirmed";
              const pay = status === "completed" ? (r < 0.75 ? "paid" : r < 0.775 ? "partial" : r < 0.79 ? "courtesy" : r < 0.81 ? "unpaid" : "paid") : "unpaid";
              const customer = pick(cust);
              const tip = pay === "paid" && rand() < 0.15 ? 500 : 0;
              const paid = pay === "paid" ? s.priceCents + tip : pay === "partial" ? Math.round(s.priceCents / 2) : 0;
              const dueDate = pay === "partial" || pay === "unpaid" ? (rand() < 0.6 ? localDateKey(new Date(startsAt.getTime() + Math.floor(rand() * 14) * 864e5), tz) : null) : null;
              const [appt] = await tx
                .insert(appointments)
                .values({
                  tenantId: tenant.id,
                  customerId: customer.id,
                  professionalId: pro.id,
                  startsAt,
                  endsAt,
                  blockEndsAt,
                  status: status as "completed",
                  origin: rand() < 0.7 ? "online" : "manual",
                  paymentStatus: pay as "paid",
                  totalCents: s.priceCents,
                  tipCents: tip,
                  paidCents: paid,
                  payDueDate: dueDate,
                  manageTokenHash: createHash("sha256").update(randomBytes(16)).digest("hex"),
                  confirmedAt: status === "confirmed" || status === "completed" ? startsAt : null,
                  cancelledAt: status === "cancelled" ? new Date(startsAt.getTime() - 26 * 3600_000) : null,
                  cancelReason: status === "cancelled" ? pick(["Imprevisto no trabalho", "Viagem", "Doente", null]) : null,
                })
                .returning({ id: appointments.id });
              await tx.insert(appointmentItems).values({
                tenantId: tenant.id,
                appointmentId: appt.id,
                serviceId: s.id,
                name: s.name,
                priceCents: s.priceCents,
                durationMinutes: s.durationMinutes,
              });
              if (paid > 0) {
                await tx.insert(payments).values({ tenantId: tenant.id, appointmentId: appt.id, amountCents: paid, method: pick(["pix", "pix", "pix", "cash", "debit", "credit"] as const), paidAt: endsAt });
              }
              created++;
              cursor += total;
            } else {
              cursor += pick([15, 30, 30, 60]);
            }
          }
        }
      }
    }
    // Produtos (Loja) e despesas do mês para o financeiro de exemplo
    const prodSeed = b.slug === "barbeariajoao"
      ? [["Pomada modeladora", 4500, 1800, 12, 3], ["Óleo para barba", 3900, 1500, 2, 3], ["Shampoo anticaspa", 3200, 1200, 8, 2]]
      : [["Kit lixa e palito", 1500, 500, 20, 5], ["Óleo de cutícula", 2500, 900, 6, 3], ["Base fortalecedora", 3500, 1400, 1, 2]];
    await tx.insert(products).values(prodSeed.map(([name, price, cost, stock, min]) => ({ tenantId: tenant.id, name: name as string, priceCents: price as number, costCents: cost as number, stock: stock as number, minStock: min as number, commissionBps: 1000 })));
    const month = todayKey.slice(0, 8);
    await tx.insert(expenses).values([
      { tenantId: tenant.id, description: "Aluguel", category: "Fixo", amountCents: b.slug === "barbeariajoao" ? 180000 : 90000, spentOn: `${month}05` },
      { tenantId: tenant.id, description: "Material", category: "Insumos", amountCents: 32000, spentOn: `${month}10` },
      { tenantId: tenant.id, description: "Energia", category: "Fixo", amountCents: 21000, spentOn: `${month}12` },
    ]);
    // Fase 5: cupom, promoção de horário vago e avaliações dos atendimentos concluídos
    await tx.insert(coupons).values({ tenantId: tenant.id, code: "PRIMEIRA10", percent: 10, maxUses: 50 });
    await tx.insert(promotions).values({ tenantId: tenant.id, weekday: 2, startMinute: H(9), endMinute: H(12), percent: 15 });
    const done = await tx.select({ id: appointments.id, customerId: appointments.customerId }).from(appointments).where(eq(appointments.status, "completed")).limit(40);
    const COMMENTS = ["Atendimento excelente, super recomendo!", "Pontual e caprichoso. Voltarei!", "Ambiente muito bom e preço justo.", null, "Melhor da região.", null, "Gostei muito, só achei a espera um pouco longa.", null];
    for (const [i, d] of done.entries()) {
      if (i % 3 === 2) continue;
      await tx.insert(reviews).values({ tenantId: tenant.id, appointmentId: d.id, customerId: d.customerId, tokenHash: createHash("sha256").update(randomBytes(16)).digest("hex"), rating: i % 7 === 6 ? 4 : 5, comment: COMMENTS[i % COMMENTS.length], answeredAt: new Date() });
    }
    return { services: svc.length, professionals: pros.length, customers: cust.length, appointments: created };
  });
  console.log(`✓ /${b.slug}: ${counts.professionals} profissionais, ${counts.services} serviços, ${counts.customers} clientes, ${counts.appointments} agendamentos`);
  console.log(`  login: ${b.owner.email} / ${DEFAULT_PASSWORD}`);
}

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@exemplo.com.br").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "admin12345";
  await ensureUser("Dono da plataforma", adminEmail, { admin: true, password: adminPassword });
  console.log(`✓ super-admin: ${adminEmail} / ${adminPassword}`);
  await seedBusiness(BARBEARIA);
  await seedBusiness(LUCIA);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
