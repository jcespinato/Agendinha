import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { platformDb } from "@/db/client";
import { sessions } from "@/db/schema";
import * as appointmentsRoute from "@/app/api/v1/appointments/route";
import * as customerByIdRoute from "@/app/api/v1/customers/[id]/route";
import * as customersRoute from "@/app/api/v1/customers/route";
import * as professionalsRoute from "@/app/api/v1/professionals/route";
import * as publicRoute from "@/app/api/v1/public/[slug]/route";
import * as servicesRoute from "@/app/api/v1/services/route";
import * as slugCheckRoute from "@/app/api/v1/slug-check/route";
import * as healthRoute from "@/app/api/health/route";
import * as mediaRoute from "@/app/api/v1/media/[tenantId]/[mediaId]/route";
import { addService } from "@/server/admin-business";
import { getCustomer } from "@/server/repo/customers";
import { hashToken } from "@/server/auth/session";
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
  "api/v1/services/route.ts": { kind: "tenant", module: servicesRoute, methods: ["GET"] },
  "api/v1/professionals/route.ts": { kind: "tenant", module: professionalsRoute, methods: ["GET"] },
  "api/v1/media/[tenantId]/[mediaId]/route.ts": { kind: "public-tenant", module: mediaRoute, methods: ["GET"] },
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

describe("GET /api/v1/media/{tenantId}/{mediaId}", () => {
  it("serve a foto do negócio certo e recusa pelo endereço de outro", async () => {
    const sharp = (await import("sharp")).default;
    const buf = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#000" } }).png().toBuffer();
    const s = await addService(A.tenantId, { name: "Foto", durationMinutes: 30, priceCents: 1, photo: new File([new Uint8Array(buf)], "a.png", { type: "image/png" }) }, A.userId);
    const mediaId = s.photoUrl!.split("/").pop()!;
    const ok = await call(mediaRoute, "GET", s.photoUrl!, { params: { tenantId: A.tenantId, mediaId } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/webp");
    const cross = await call(mediaRoute, "GET", `/api/v1/media/${B.tenantId}/${mediaId}`, { params: { tenantId: B.tenantId, mediaId } });
    expect(cross.status).toBe(404);
    const junk = await call(mediaRoute, "GET", "/api/v1/media/x/y", { params: { tenantId: "x", mediaId: "y" } });
    expect(junk.status).toBe(404);
  });
});
