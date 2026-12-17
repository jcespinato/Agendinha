import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { platformDb } from "@/db/client";
import { tenantSlugHistory, users } from "@/db/schema";
import { hashPassword } from "@/server/auth/password";
import { SlugError, changeSlug, checkSlug, createTenant, resolveSlug } from "@/server/tenants";
import { createTenantFixture } from "./fixtures";

async function newUser() {
  const [u] = await platformDb()
    .insert(users)
    .values({ name: "X", email: `${crypto.randomUUID()}@teste.dev`, passwordHash: await hashPassword("senha12345") })
    .returning();
  return u;
}

describe("criação de negócio e slug (RF-31, RF-35, §7.2)", () => {
  it("cria em teste grátis de 7 dias com o dono como profissional", async () => {
    const u = await newUser();
    const tn = await createTenant({ name: "Studio Teste", slug: `studio-${Date.now().toString(36)}`, ownerUserId: u.id });
    expect(tn.status).toBe("trial");
    const days = (tn.trialEndsAt!.getTime() - Date.now()) / 864e5;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
  });

  it("recusa slug reservado, inválido ou já usado", async () => {
    const u = await newUser();
    const A = await createTenantFixture("dup");
    for (const [slug, problem] of [
      ["admin", "reserved"],
      ["app", "reserved"],
      ["Ab", "too_short"],
      [A.slug, "taken"],
    ] as const) {
      const err = await createTenant({ name: "X", slug, ownerUserId: u.id }).catch((e) => e);
      expect(err).toBeInstanceOf(SlugError);
      expect((err as SlugError).problem).toBe(problem);
    }
  });

  it("troca de slug mantém redirecionamento do antigo por 90 dias e o reserva", async () => {
    const A = await createTenantFixture("old");
    const oldSlug = A.slug;
    const newSlug = `novo-${Date.now().toString(36)}`;
    await changeSlug(A.tenantId, newSlug, A.userId);
    expect(await resolveSlug(oldSlug)).toEqual({ kind: "redirect", slug: newSlug });
    const r = await resolveSlug(newSlug);
    expect(r.kind === "tenant" && r.tenant.id).toBe(A.tenantId);
    const [h] = await platformDb().select().from(tenantSlugHistory).where(eq(tenantSlugHistory.slug, oldSlug));
    const days = (h.expiresAt.getTime() - Date.now()) / 864e5;
    expect(Math.round(days)).toBe(90);
    // Outro negócio não pode pegar o slug antigo enquanto redireciona…
    expect(await checkSlug(oldSlug)).toBe("taken");
    // …mas o próprio negócio pode voltar para ele.
    expect(await checkSlug(oldSlug, A.tenantId)).toBeNull();
  });

  it("slug inexistente → não encontrado", async () => {
    expect(await resolveSlug("nao-existe-mesmo")).toEqual({ kind: "not_found" });
    expect(await resolveSlug("../etc")).toEqual({ kind: "not_found" });
  });
});
