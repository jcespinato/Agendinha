import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { platformDb, withTenant } from "@/db/client";
import { media, professionalServices, services, users, workingHours } from "@/db/schema";
import { addService, createBusiness, removeService, updateService } from "@/server/admin-business";
import { hashPassword } from "@/server/auth/password";
import { ImageError, loadImage } from "@/server/media";
import { listServices } from "@/server/repo/catalog";
import { SlugError } from "@/server/tenants";
import { createTenantFixture } from "./fixtures";

async function admin() {
  const [u] = await platformDb()
    .insert(users)
    .values({ name: "Admin", email: `${crypto.randomUUID()}@teste.dev`, passwordHash: await hashPassword("senha12345"), isPlatformAdmin: true })
    .returning();
  return u.id;
}

async function photo(w = 3000, h = 2000) {
  const buf = await sharp({ create: { width: w, height: h, channels: 3, background: "#c0392b" } }).jpeg().toBuffer();
  return new File([new Uint8Array(buf)], "foto.jpg", { type: "image/jpeg" });
}

const uniq = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

describe("cadastro de empreendimento pelo admin", () => {
  it("cria negócio, dono, logo, jornada e serviços com fotos redimensionadas", async () => {
    const actor = await admin();
    const slug = `studio-${uniq()}`;
    const ownerEmail = `bela-${uniq()}@teste.dev`;
    const tenant = await createBusiness(
      {
        name: "Studio Bela",
        slug,
        whatsapp: "+5531998761234",
        primaryColor: "#e91e63",
        owner: { name: "Bela", email: ownerEmail, password: "senha12345" },
        logo: await photo(1200, 1200),
        services: [
          { name: "Escova", category: "Cabelo", durationMinutes: 45, priceCents: 6000, photo: await photo() },
          { name: "Hidratação", category: "cabelo", durationMinutes: 60, priceCents: 8000 },
          { name: "Design de sobrancelha", category: "Rosto", durationMinutes: 30, priceCents: 4000 },
        ],
      },
      actor,
    );
    expect(tenant.slug).toBe(slug);
    // Senha inicial escolhida pelo admin: a dona troca no primeiro acesso.
    const [owner] = await platformDb().select().from(users).where(eq(users.email, ownerEmail));
    expect(owner.mustChangePassword).toBe(true);
    expect(tenant.primaryColor).toBe("#e91e63");
    expect(tenant.logoUrl).toMatch(new RegExp(`^/api/v1/media/${tenant.id}/`));

    const svc = await listServices(tenant.id);
    expect(svc.map((s) => s.name)).toEqual(["Escova", "Hidratação", "Design de sobrancelha"]);
    expect(svc.map((s) => s.categoryName)).toEqual(["Cabelo", "Cabelo", "Rosto"]); // categoria reaproveitada
    expect(svc[0].photoUrl).toBeTruthy();
    expect(svc[1].photoUrl).toBeNull();

    const img = await loadImage(tenant.id, svc[0].photoUrl!.split("/").pop()!);
    expect(img?.contentType).toBe("image/webp");
    const meta = await sharp(img!.data).metadata();
    expect(meta.width).toBeLessThanOrEqual(800);
    expect(meta.height).toBeLessThanOrEqual(800);

    const [hours, links] = await withTenant(tenant.id, async (tx) => [
      await tx.select().from(workingHours),
      await tx.select().from(professionalServices),
    ]);
    expect(hours.length).toBe(11);
    expect(links.length).toBe(3);
  });

  it("slug em uso não cria nada (nem o usuário dono)", async () => {
    const actor = await admin();
    const A = await createTenantFixture("dupadm");
    const email = `x-${uniq()}@teste.dev`;
    await expect(
      createBusiness({ name: "X", slug: A.slug, owner: { name: "X", email, password: "senha12345" }, services: [] }, actor),
    ).rejects.toBeInstanceOf(SlugError);
    expect(await platformDb().select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it("foto inválida desfaz o cadastro inteiro", async () => {
    const actor = await admin();
    const slug = `ruim-${uniq()}`;
    const bad = new File([new Uint8Array([1, 2, 3, 4])], "x.jpg", { type: "image/jpeg" });
    await expect(
      createBusiness(
        { name: "Ruim", slug, owner: { name: "R", email: `r-${uniq()}@teste.dev`, password: "senha12345" }, services: [{ name: "S", durationMinutes: 30, priceCents: 100, photo: bad }] },
        actor,
      ),
    ).rejects.toBeInstanceOf(ImageError);
    // o endereço continua livre
    const again = await createBusiness(
      { name: "Ruim", slug, owner: { name: "R", email: `r2-${uniq()}@teste.dev`, password: "senha12345" }, services: [] },
      actor,
    );
    expect(again.slug).toBe(slug);
  });

  it("edita, oculta e exclui serviços", async () => {
    const actor = await admin();
    const A = await createTenantFixture("edit");
    const s = await addService(A.tenantId, { name: "Pezinho", durationMinutes: 15, priceCents: 1500, photo: await photo() }, actor);
    const upd = await updateService(A.tenantId, s.id, { name: "Pezinho", durationMinutes: 15, priceCents: 2000, active: false }, actor);
    expect(upd?.priceCents).toBe(2000);
    expect(upd?.photoUrl).toBe(s.photoUrl); // sem foto nova, mantém a antiga
    expect((await listServices(A.tenantId, { onlyActive: true })).map((x) => x.id)).not.toContain(s.id);
    expect(await removeService(A.tenantId, s.id, actor)).toBe(true);
    expect((await listServices(A.tenantId)).map((x) => x.id)).not.toContain(s.id);
  });

  it("não edita nem exclui serviço de outro negócio", async () => {
    const actor = await admin();
    const A = await createTenantFixture("ea");
    const B = await createTenantFixture("eb");
    expect(await updateService(A.tenantId, B.serviceId, { name: "Hack", durationMinutes: 15, priceCents: 1, active: true }, actor)).toBeNull();
    expect(await removeService(A.tenantId, B.serviceId, actor)).toBe(false);
    const [still] = await withTenant(B.tenantId, (tx) => tx.select().from(services).where(eq(services.id, B.serviceId)));
    expect(still.name).toBe("Corte eb");
    expect(still.deletedAt).toBeNull();
  });

  it("imagem de um negócio não abre pelo endereço de outro", async () => {
    const actor = await admin();
    const A = await createTenantFixture("ma");
    const B = await createTenantFixture("mb");
    const s = await addService(A.tenantId, { name: "Com foto", durationMinutes: 30, priceCents: 100, photo: await photo(400, 400) }, actor);
    const mediaId = s.photoUrl!.split("/").pop()!;
    expect(await loadImage(A.tenantId, mediaId)).not.toBeNull();
    expect(await loadImage(B.tenantId, mediaId)).toBeNull();
    const all = await withTenant(B.tenantId, (tx) => tx.select({ id: media.id }).from(media));
    expect(all.map((m) => m.id)).not.toContain(mediaId);
  });
});
