import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { appointments, auditLog, customers, memberships, sessions, users } from "@/db/schema";
import * as appointmentsRoute from "@/app/api/v1/appointments/route";
import * as customerByIdRoute from "@/app/api/v1/customers/[id]/route";
import * as customerExportRoute from "@/app/api/v1/customers/[id]/export/route";
import * as customerAnonymizeRoute from "@/app/api/v1/customers/[id]/anonymize/route";
import * as customersRoute from "@/app/api/v1/customers/route";
import * as professionalsRoute from "@/app/api/v1/professionals/route";
import * as publicRoute from "@/app/api/v1/public/[slug]/route";
import * as servicesRoute from "@/app/api/v1/services/route";
import * as slugCheckRoute from "@/app/api/v1/slug-check/route";
import * as healthRoute from "@/app/api/health/route";
import { getCustomer } from "@/server/repo/customers";
import { createSession, hashToken } from "@/server/auth/session";
import { hashPassword } from "@/server/auth/password";
import { createTenantFixture, type TenantFixture } from "./fixtures";

/**
 * Isolamento em CADA rota da API (SDD §11): o negócio A nunca lê nem altera dados do B.
 * Toda rota nova precisa entrar na MATRIZ abaixo; o primeiro teste falha se alguma ficar de fora.
 */
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Kind = "platform" | "public-tenant" | "tenant";
type Entry = { kind: Kind; module: Record<string, unknown>; methods: string[] };

const MATRIX: Record<string, Entry> = {
  "api/health/route.ts": { kind: "platform", module: healthRoute, methods: ["GET"] },
  "api/v1/slug-check/route.ts": { kind: "platform", module: slugCheckRoute, methods: ["GET"] },
  "api/v1/public/[slug]/route.ts": { kind: "public-tenant", module: publicRoute, methods: ["GET"] },
  "api/v1/appointments/route.ts": { kind: "tenant", module: appointmentsRoute, methods: ["GET"] },
  "api/v1/customers/route.ts": { kind: "tenant", module: customersRoute, methods: ["GET"] },
  "api/v1/customers/[id]/route.ts": { kind: "tenant", module: customerByIdRoute, methods: ["GET", "PATCH"] },
  "api/v1/customers/[id]/export/route.ts": { kind: "tenant", module: customerExportRoute, methods: ["GET"] },
  "api/v1/customers/[id]/anonymize/route.ts": { kind: "tenant", module: customerAnonymizeRoute, methods: ["POST"] },
  "api/v1/services/route.ts": { kind: "tenant", module: servicesRoute, methods: ["GET"] },
  "api/v1/professionals/route.ts": { kind: "tenant", module: professionalsRoute, methods: ["GET"] },
};

const HTTP = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === "route.ts" ? [full] : [];
  });
}

const call = (mod: Record<string, unknown>, method: string, url: string, opts: { cookie?: string; params?: Record<string, string>; body?: unknown } = {}) => {
  const fn = mod[method] as Handler;
  const req = new Request(`http://localhost${url}`, {
    method,
    headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), "content-type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return fn(req, { params: Promise.resolve(opts.params ?? {}) });
};

let A: TenantFixture;
let B: TenantFixture;
const idsOf = (f: TenantFixture) => [f.tenantId, f.customerId, f.serviceId, f.professionalId, f.appointmentId];

beforeAll(async () => {
  A = await createTenantFixture("ra");
  B = await createTenantFixture("rb");
});

describe("matriz de rotas", () => {
  it("toda rota da API está na matriz de isolamento, com todos os métodos", () => {
    const appDir = join(process.cwd(), "src/app");
    const files = routeFiles(join(appDir, "api")).map((f) => relative(appDir, f).replace(/\\/g, "/"));
    expect(files.sort()).toEqual(Object.keys(MATRIX).sort());
    for (const [file, entry] of Object.entries(MATRIX)) {
      const exported = HTTP.filter((m) => typeof entry.module[m] === "function");
      expect(exported.sort(), file).toEqual([...entry.methods].sort());
    }
  });
});

const tenantListRoutes = [
  ["/api/v1/appointments", appointmentsRoute, "appointmentId"],
  ["/api/v1/customers", customersRoute, "customerId"],
  ["/api/v1/services", servicesRoute, "serviceId"],
  ["/api/v1/professionals", professionalsRoute, "professionalId"],
] as const;

describe.each(tenantListRoutes)("GET %s", (url, mod, key) => {
  it("sem login → 401", async () => {
    const res = await call(mod, "GET", url);
    expect(res.status).toBe(401);
  });
  it("A vê os próprios dados e nenhum id de B", async () => {
    const res = await call(mod, "GET", url, { cookie: A.cookie });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(A[key]);
    for (const id of idsOf(B)) expect(text).not.toContain(id);
  });
  it("B vê os próprios dados e nenhum id de A", async () => {
    const text = await (await call(mod, "GET", url, { cookie: B.cookie })).text();
    expect(text).toContain(B[key]);
    for (const id of idsOf(A)) expect(text).not.toContain(id);
  });
});

describe("/api/v1/customers/{id}", () => {
  it("A lê o próprio cliente", async () => {
    const res = await call(customerByIdRoute, "GET", `/api/v1/customers/${A.customerId}`, { cookie: A.cookie, params: { id: A.customerId } });
    expect(res.status).toBe(200);
  });
  it("A não lê o cliente de B (404, sem revelar que existe)", async () => {
    const res = await call(customerByIdRoute, "GET", `/api/v1/customers/${B.customerId}`, { cookie: A.cookie, params: { id: B.customerId } });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(B.customerId);
  });
  it("A não altera o cliente de B", async () => {
    const res = await call(customerByIdRoute, "PATCH", `/api/v1/customers/${B.customerId}`, {
      cookie: A.cookie,
      params: { id: B.customerId },
      body: { name: "Alterado por A" },
    });
    expect(res.status).toBe(404);
    expect((await getCustomer(B.tenantId, B.customerId))?.name).toBe("Cliente rb");
  });
  it("A altera o próprio cliente", async () => {
    const res = await call(customerByIdRoute, "PATCH", `/api/v1/customers/${A.customerId}`, {
      cookie: A.cookie,
      params: { id: A.customerId },
      body: { notes: "Prefere degradê" },
    });
    expect(res.status).toBe(200);
  });
  it("sem login → 401", async () => {
    const res = await call(customerByIdRoute, "GET", `/api/v1/customers/${A.customerId}`, { params: { id: A.customerId } });
    expect(res.status).toBe(401);
  });
});

describe("LGPD: exportar e anonimizar cliente", () => {
  const newCustomer = (f: TenantFixture, name: string) =>
    withTenant(f.tenantId, async (tx) => {
      const [c] = await tx
        .insert(customers)
        .values({ tenantId: f.tenantId, name, phone: `+55119${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, email: "pessoa@teste.dev", notes: "alergia a X" })
        .returning();
      return c.id;
    });

  it("A exporta o próprio cliente, com os agendamentos e sem tokens internos", async () => {
    const res = await call(customerExportRoute, "GET", `/api/v1/customers/${A.customerId}/export`, { cookie: A.cookie, params: { id: A.customerId } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const body = await res.json();
    expect(body.cliente.id).toBe(A.customerId);
    expect(body.agendamentos.map((a: { id: string }) => a.id)).toContain(A.appointmentId);
    const text = JSON.stringify(body);
    expect(text).not.toContain("manageTokenHash");
    expect(text).not.toContain("tenantId");
  });

  it("A não exporta nem anonimiza o cliente de B (404)", async () => {
    const exp = await call(customerExportRoute, "GET", `/api/v1/customers/${B.customerId}/export`, { cookie: A.cookie, params: { id: B.customerId } });
    expect(exp.status).toBe(404);
    expect(await exp.text()).not.toContain("Cliente rb");
    const anon = await call(customerAnonymizeRoute, "POST", `/api/v1/customers/${B.customerId}/anonymize`, {
      cookie: A.cookie,
      params: { id: B.customerId },
      body: { confirmar: true },
    });
    expect(anon.status).toBe(404);
    expect((await getCustomer(B.tenantId, B.customerId))?.name).toBe("Cliente rb");
  });

  it("sem login → 401", async () => {
    const res = await call(customerExportRoute, "GET", `/api/v1/customers/${A.customerId}/export`, { params: { id: A.customerId } });
    expect(res.status).toBe(401);
  });

  it("anonimizar exige confirmação explícita", async () => {
    const id = await newCustomer(A, "Sem confirmação");
    const res = await call(customerAnonymizeRoute, "POST", `/api/v1/customers/${id}/anonymize`, { cookie: A.cookie, params: { id }, body: {} });
    expect(res.status).toBe(400);
    expect((await getCustomer(A.tenantId, id))?.name).toBe("Sem confirmação");
  });

  it("anonimizar apaga os dados pessoais, inclusive do log de auditoria, e mantém os agendamentos", async () => {
    const id = await newCustomer(A, "Maria Pessoa");
    await withTenant(A.tenantId, (tx) =>
      tx.insert(auditLog).values({ tenantId: A.tenantId, action: "customer.update", entity: "customer", entityId: id, before: { name: "Maria Pessoa" } }),
    );
    const res = await call(customerAnonymizeRoute, "POST", `/api/v1/customers/${id}/anonymize`, { cookie: A.cookie, params: { id }, body: { confirmar: true } });
    expect(res.status).toBe(200);
    expect(await getCustomer(A.tenantId, id)).toBeNull();
    const [row] = await withTenant(A.tenantId, (tx) => tx.select().from(customers).where(eq(customers.id, id)));
    expect(row).toMatchObject({ name: "Cliente anonimizado", phone: "+999000000000", email: null, notes: null, birthDate: null, messagesConsent: false });
    expect(row.deletedAt).not.toBeNull();
    const logs = await withTenant(A.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, id)));
    expect(JSON.stringify(logs)).not.toContain("Maria Pessoa");
    expect(logs.map((l) => l.action)).toContain("customer.anonymize");
    // o cliente original de A e os agendamentos dele continuam lá
    const appts = await withTenant(A.tenantId, (tx) => tx.select().from(appointments).where(eq(appointments.customerId, A.customerId)));
    expect(appts.length).toBeGreaterThan(0);
  });

  it("profissional (sem papel de dono/gerente) não exporta nem anonimiza", async () => {
    const [u] = await platformDb()
      .insert(users)
      .values({ name: "Profissional A", email: `pro-${Date.now()}@teste.dev`, passwordHash: await hashPassword("senha12345") })
      .returning();
    await withTenant(A.tenantId, (tx) => tx.insert(memberships).values({ tenantId: A.tenantId, userId: u.id, role: "professional" }));
    const { token } = await createSession(u.id, { activeTenantId: A.tenantId });
    const cookie = `agd_sid=${encodeURIComponent(token)}`;
    const exp = await call(customerExportRoute, "GET", `/api/v1/customers/${A.customerId}/export`, { cookie, params: { id: A.customerId } });
    expect(exp.status).toBe(403);
    const anon = await call(customerAnonymizeRoute, "POST", `/api/v1/customers/${A.customerId}/anonymize`, {
      cookie,
      params: { id: A.customerId },
      body: { confirmar: true },
    });
    expect(anon.status).toBe(403);
  });
});

describe("sessão adulterada", () => {
  it("trocar o negócio ativo da sessão de A para B não dá acesso (vínculo é conferido)", async () => {
    const token = decodeURIComponent(A.cookie.split("=")[1]);
    await platformDb().update(sessions).set({ activeTenantId: B.tenantId }).where(eq(sessions.id, hashToken(token)));
    try {
      for (const [url, mod] of tenantListRoutes) {
        const res = await call(mod, "GET", url, { cookie: A.cookie });
        expect(res.status, url).toBe(403);
      }
    } finally {
      await platformDb().update(sessions).set({ activeTenantId: A.tenantId }).where(eq(sessions.id, hashToken(token)));
    }
  });
});

describe("GET /api/v1/public/{slug}", () => {
  it("devolve só os serviços e a equipe do negócio do slug", async () => {
    const res = await call(publicRoute, "GET", `/api/v1/public/${A.slug}`, { params: { slug: A.slug } });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(A.serviceId);
    for (const id of idsOf(B)) expect(text).not.toContain(id);
    // Dados internos não vazam na rota pública
    expect(text).not.toContain(A.customerId);
    expect(text).not.toContain(A.appointmentId);
    expect(text).not.toContain(A.tenantId);
  });
  it("slug desconhecido → 404", async () => {
    const res = await call(publicRoute, "GET", "/api/v1/public/nao-existe", { params: { slug: "nao-existe" } });
    expect(res.status).toBe(404);
  });
});

describe("rotas de plataforma", () => {
  it("health responde", async () => {
    expect((await call(healthRoute, "GET", "/api/health")).status).toBe(200);
  });
  it("slug-check não revela dados do negócio", async () => {
    const res = await call(slugCheckRoute, "GET", `/api/v1/slug-check?slug=${A.slug}`);
    const body = await res.json();
    expect(body).toEqual({ available: false, problem: "taken" });
  });
});
