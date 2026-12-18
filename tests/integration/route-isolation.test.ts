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
import * as calendarRoute from "@/app/api/v1/public/[slug]/calendar/route";
import * as slotsRoute from "@/app/api/v1/public/[slug]/slots/route";
import * as dayRoute from "@/app/api/v1/public/[slug]/day/route";
import * as bookingsRoute from "@/app/api/v1/public/[slug]/bookings/route";
import * as exportRoute from "@/app/api/v1/customers/export/route";
import * as waWebhookRoute from "@/app/api/v1/webhooks/whatsapp/[tenantId]/[secret]/route";
import * as metaWebhookRoute from "@/app/api/v1/webhooks/meta/route";
import * as waitlistRoute from "@/app/api/v1/public/[slug]/waitlist/route";
import * as signupRoute from "@/app/api/v1/public/[slug]/cadastro/route";
import * as manageRoute from "@/app/api/v1/public/[slug]/manage/[token]/route";
import * as mcpRoute from "@/app/api/mcp/route";
import * as oauthMetaRoute from "@/app/api/oauth/metadata/route";
import * as oauthPrRoute from "@/app/api/oauth/protected-resource/route";
import * as oauthRegisterRoute from "@/app/api/oauth/register/route";
import * as oauthTokenRoute from "@/app/api/oauth/token/route";
import * as oauthRevokeRoute from "@/app/api/oauth/revoke/route";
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
  "api/v1/public/[slug]/calendar/route.ts": { kind: "public-tenant", module: calendarRoute, methods: ["GET"] },
  "api/v1/public/[slug]/slots/route.ts": { kind: "public-tenant", module: slotsRoute, methods: ["GET"] },
  "api/v1/public/[slug]/day/route.ts": { kind: "public-tenant", module: dayRoute, methods: ["GET"] },
  "api/v1/public/[slug]/bookings/route.ts": { kind: "public-tenant", module: bookingsRoute, methods: ["POST"] },
  "api/v1/webhooks/whatsapp/[tenantId]/[secret]/route.ts": { kind: "public-tenant", module: waWebhookRoute, methods: ["POST"] },
  "api/v1/webhooks/meta/route.ts": { kind: "platform", module: metaWebhookRoute, methods: ["GET", "POST"] },
  "api/v1/public/[slug]/waitlist/route.ts": { kind: "public-tenant", module: waitlistRoute, methods: ["POST"] },
  "api/v1/public/[slug]/cadastro/route.ts": { kind: "public-tenant", module: signupRoute, methods: ["POST"] },
  "api/v1/customers/export/route.ts": { kind: "tenant", module: exportRoute, methods: ["GET"] },
  "api/v1/public/[slug]/manage/[token]/route.ts": { kind: "public-tenant", module: manageRoute, methods: ["POST"] },
  // Assistente (MCP + OAuth). O isolamento do /mcp é testado em tests/integration/mcp.test.ts.
  "api/mcp/route.ts": { kind: "tenant", module: mcpRoute, methods: ["GET", "POST"] },
  "api/oauth/metadata/route.ts": { kind: "platform", module: oauthMetaRoute, methods: ["GET"] },
  "api/oauth/protected-resource/route.ts": { kind: "platform", module: oauthPrRoute, methods: ["GET"] },
  "api/oauth/register/route.ts": { kind: "platform", module: oauthRegisterRoute, methods: ["POST"] },
  "api/oauth/token/route.ts": { kind: "platform", module: oauthTokenRoute, methods: ["POST"] },
  "api/oauth/revoke/route.ts": { kind: "platform", module: oauthRevokeRoute, methods: ["POST"] },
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

describe("agendamento público por slug", () => {
  const nextMonday = () => {
    const d = new Date(Date.now() + 3 * 864e5);
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };

  it("horários e dia do slug A não aceitam serviço de B", async () => {
    const date = nextMonday();
    const ok = await call(slotsRoute, "GET", `/api/v1/public/${A.slug}/slots?date=${date}&services=${A.serviceId}`, { params: { slug: A.slug } });
    expect(ok.status).toBe(200);
    const text = await ok.text();
    for (const id of idsOf(B)) expect(text).not.toContain(id);
    const cross = await call(slotsRoute, "GET", `/api/v1/public/${A.slug}/slots?date=${date}&services=${B.serviceId}`, { params: { slug: A.slug } });
    expect(cross.status).toBe(400);
    const cal = await call(calendarRoute, "GET", `/api/v1/public/${A.slug}/calendar?from=${date}&days=3&services=${B.serviceId}`, { params: { slug: A.slug } });
    expect(cal.status).toBe(400);
    const crossPro = await call(slotsRoute, "GET", `/api/v1/public/${A.slug}/slots?date=${date}&services=${A.serviceId}&pro=${B.professionalId}`, { params: { slug: A.slug } });
    expect(crossPro.status).toBe(400);
    const day = await call(dayRoute, "GET", `/api/v1/public/${A.slug}/day?date=${date}`, { params: { slug: A.slug } });
    const dayText = await day.text();
    expect(dayText).toContain(A.serviceId);
    for (const id of idsOf(B)) expect(dayText).not.toContain(id);
  });

  it("reserva pelo slug A fica só em A; serviço de B é recusado; token de A não funciona no slug B", async () => {
    const date = nextMonday();
    const body = { serviceIds: [A.serviceId], date, minute: 600, name: "Cliente Rota", phone: "(11) 97777-1234", consent: true };
    const res = await call(bookingsRoute, "POST", `/api/v1/public/${A.slug}/bookings`, { params: { slug: A.slug }, body });
    expect(res.status).toBe(201);
    const json = await res.json();
    const token = json.manageUrl.split("/").pop();
    expect(json.manageUrl).toContain(`/${A.slug}/meu-horario/`);
    expect(JSON.stringify(json)).not.toContain(A.tenantId);

    const cross = await call(bookingsRoute, "POST", `/api/v1/public/${A.slug}/bookings`, { params: { slug: A.slug }, body: { ...body, minute: 660, serviceIds: [B.serviceId] } });
    expect(cross.status).toBe(400);

    const wrong = await call(manageRoute, "POST", `/api/v1/public/${B.slug}/manage/${token}`, { params: { slug: B.slug, token }, body: { action: "cancel" } });
    expect(wrong.status).toBe(404);
    const right = await call(manageRoute, "POST", `/api/v1/public/${A.slug}/manage/${token}`, { params: { slug: A.slug, token }, body: { action: "cancel" } });
    expect(right.status).toBe(200);
  });

  it("valida nome, WhatsApp e consentimento", async () => {
    const date = nextMonday();
    const bad = await call(bookingsRoute, "POST", `/api/v1/public/${A.slug}/bookings`, {
      params: { slug: A.slug },
      body: { serviceIds: [A.serviceId], date, minute: 720, name: "", phone: "123", consent: true },
    });
    expect(bad.status).toBe(400);
    const paths = (await bad.json()).error.details.map((d: { path: string[] }) => d.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["name", "phone"]));
    const noConsent = await call(bookingsRoute, "POST", `/api/v1/public/${A.slug}/bookings`, {
      params: { slug: A.slug },
      body: { serviceIds: [A.serviceId], date, minute: 720, name: "Ana", phone: "(11) 97777-1235", consent: false },
    });
    expect(noConsent.status).toBe(400);
  });
});

describe("GET /api/v1/customers/export", () => {
  it("sem login → 401; A exporta só os próprios clientes", async () => {
    expect((await call(exportRoute, "GET", "/api/v1/customers/export")).status).toBe(401);
    const res = await call(exportRoute, "GET", "/api/v1/customers/export", { cookie: A.cookie });
    expect(res.status).toBe(200);
    const csv = await res.text();
    expect(csv).toContain("Cliente ra");
    expect(csv).not.toContain("Cliente rb");
  });
});

describe("POST /api/v1/webhooks/whatsapp/{tenantId}/{segredo}", () => {
  it("segredo errado, de outro negócio ou id inválido → 404, sem efeito", async () => {
    const { startConnection } = await import("@/server/whatsapp/connection");
    const { getTenantById } = await import("@/server/tenants");
    await startConnection((await getTenantById(A.tenantId))!, A.userId);
    const body = { event: "messages.upsert", data: { key: { remoteJid: "5511999999999@s.whatsapp.net", fromMe: false, id: "x" }, message: { conversation: "SAIR" } } };
    for (const [tenantId, secret] of [[A.tenantId, "errado"], [B.tenantId, "errado"], ["x", "y"]]) {
      const res = await call(waWebhookRoute, "POST", `/api/v1/webhooks/whatsapp/${tenantId}/${secret}`, { params: { tenantId, secret }, body });
      expect(res.status).toBe(404);
    }
  });
});

describe("/api/v1/webhooks/meta (WhatsApp oficial)", () => {
  it("verificação só com o token certo; POST sem a assinatura da Meta → 403, sem efeito", async () => {
    process.env.WHATSAPP_CLOUD_VERIFY_TOKEN = "tok-verif";
    process.env.WHATSAPP_CLOUD_APP_SECRET = "seg-app";
    try {
      const ok = await call(metaWebhookRoute, "GET", "/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=tok-verif&hub.challenge=123");
      expect(ok.status).toBe(200);
      expect(await ok.text()).toBe("123");
      expect((await call(metaWebhookRoute, "GET", "/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1")).status).toBe(403);
      const body = { entry: [{ changes: [{ value: { messages: [{ from: "5511999999999", id: "x", type: "text", text: { body: "SAIR" } }] } }] }] };
      expect((await call(metaWebhookRoute, "POST", "/api/v1/webhooks/meta", { body })).status).toBe(403);
    } finally {
      delete process.env.WHATSAPP_CLOUD_VERIFY_TOKEN;
      delete process.env.WHATSAPP_CLOUD_APP_SECRET;
    }
  });
});

describe("POST /api/v1/public/{slug}/waitlist", () => {
  it("entra na espera do slug certo; serviço de outro negócio não vale", async () => {
    const body = { serviceIds: [A.serviceId], date: "2030-01-07", name: "Espera Rota", phone: "(11) 96666-1234", consent: true };
    const ok = await call(waitlistRoute, "POST", `/api/v1/public/${A.slug}/waitlist`, { params: { slug: A.slug }, body });
    expect(ok.status).toBe(201);
    const noConsent = await call(waitlistRoute, "POST", `/api/v1/public/${A.slug}/waitlist`, { params: { slug: A.slug }, body: { ...body, consent: false } });
    expect(noConsent.status).toBe(400);
    const cross = await call(waitlistRoute, "POST", `/api/v1/public/${A.slug}/waitlist`, { params: { slug: A.slug }, body: { ...body, serviceIds: [B.serviceId] } });
    expect(cross.status).toBe(400);
  });
});

describe("POST /api/v1/public/{slug}/cadastro", () => {
  it("cadastra o cliente só no negócio do slug e exige consentimento", async () => {
    const { listCustomers } = await import("@/server/repo/customers");
    const body = { name: "Cadastro Rota", phone: "(11) 95555-4321", consent: true };
    const ok = await call(signupRoute, "POST", `/api/v1/public/${A.slug}/cadastro`, { params: { slug: A.slug }, body });
    expect(ok.status).toBe(201);
    const again = await call(signupRoute, "POST", `/api/v1/public/${A.slug}/cadastro`, { params: { slug: A.slug }, body });
    expect(again.status).toBe(201);
    const noConsent = await call(signupRoute, "POST", `/api/v1/public/${A.slug}/cadastro`, { params: { slug: A.slug }, body: { ...body, consent: false } });
    expect(noConsent.status).toBe(400);
    const badPhone = await call(signupRoute, "POST", `/api/v1/public/${A.slug}/cadastro`, { params: { slug: A.slug }, body: { ...body, phone: "123" } });
    expect(badPhone.status).toBe(400);
    expect((await listCustomers(A.tenantId, { q: "Cadastro Rota" })).length).toBe(1);
    expect((await listCustomers(B.tenantId, { q: "Cadastro Rota" })).length).toBe(0);
  });
});
