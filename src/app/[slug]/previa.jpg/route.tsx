import { ImageResponse } from "next/og";
import sharp from "sharp";
import { loadImage } from "@/server/media";
import { resolveSlug } from "@/server/tenants";
import { initialOf } from "@/server/app-icon";
import { t } from "@/i18n";

/** Lê uma imagem do negócio e devolve como data URI PNG (o gerador de imagem não lê WebP). */
async function asDataUri(tenantId: string, url: string | null, w: number, h: number): Promise<string | null> {
  const m = url?.match(/\/api\/v1\/media\/([^/]+)\/([^/?]+)/);
  if (!m || m[1] !== tenantId) return null;
  const row = await loadImage(m[1], m[2]);
  if (!row) return null;
  const png = await sharp(row.data).resize(w, h, { fit: "cover" }).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/**
 * Prévia do link (1200×630, JPEG) que aparece no WhatsApp, Instagram etc. quando o
 * empreendedor compartilha a página: capa ao fundo, foto redonda, nome e chamada.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const res = await resolveSlug((await ctx.params).slug);
  if (res.kind !== "tenant") return new Response("Not found", { status: 404 });
  const { tenant } = res;
  const [cover, logo] = await Promise.all([
    asDataUri(tenant.id, tenant.coverUrl, 1200, 630),
    asDataUri(tenant.id, tenant.logoUrl, 240, 240),
  ]);
  const color = tenant.primaryColor;
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: color }}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" width={1200} height={630} style={{ position: "absolute", inset: 0, objectFit: "cover" }} />
        ) : null}
        <div style={{ position: "absolute", inset: 0, display: "flex", background: cover ? "linear-gradient(90deg, rgba(10,10,15,.85), rgba(10,10,15,.35))" : "linear-gradient(135deg, rgba(255,255,255,.12), rgba(0,0,0,.25))" }} />
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 48, padding: "0 80px", width: "100%" }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" width={240} height={240} style={{ borderRadius: 999, border: "8px solid white" }} />
          ) : (
            <div style={{ width: 240, height: 240, borderRadius: 999, border: "8px solid white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 120, fontWeight: 700, color: "white", background: "rgba(255,255,255,.15)" }}>
              {initialOf(tenant.name)}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", color: "white", flex: 1 }}>
            <div style={{ fontSize: tenant.name.length > 22 ? 60 : 76, fontWeight: 700, lineHeight: 1.05 }}>{tenant.name}</div>
            <div style={{ marginTop: 24, fontSize: 34, opacity: 0.9 }}>{t("preview.tagline")}</div>
            <div style={{ marginTop: 40, display: "flex" }}>
              <div style={{ background: "white", color: "#14151c", borderRadius: 999, padding: "14px 32px", fontSize: 28, fontWeight: 700 }}>{t("preview.cta")}</div>
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
  // JPEG leve: o WhatsApp só mostra a prévia grande com imagens pequenas.
  const jpg = await sharp(Buffer.from(await img.arrayBuffer())).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" } });
}
