import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { loadImage } from "@/server/media";

/** Tamanhos aceitos para o ícone do app (Android 192/512, iPhone 180). */
export const ICON_SIZES = [180, 192, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];

export function isIconSize(n: number): n is IconSize {
  return (ICON_SIZES as readonly number[]).includes(n);
}

/** Primeira letra do nome, para o ícone de quem ainda não pôs foto. */
export function initialOf(name: string): string {
  return (name.trim().match(/\p{L}|\p{N}/u)?.[0] ?? "M").toUpperCase();
}

/**
 * Ícone PNG quadrado do app: a foto do negócio (ou a inicial sobre a cor da marca).
 * "maskable" deixa uma margem para o Android recortar em círculo sem cortar a foto.
 */
export async function renderAppIcon(opts: {
  tenantId: string;
  name: string;
  color: string;
  logoUrl: string | null;
  size: IconSize;
  maskable?: boolean;
}): Promise<Buffer> {
  const { size, color } = opts;
  const inner = opts.maskable ? Math.round(size * 0.8) : size;
  let photo: Buffer | null = null;
  const m = opts.logoUrl?.match(/\/api\/v1\/media\/([^/]+)\/([^/?]+)/);
  if (m && m[1] === opts.tenantId) {
    const row = await loadImage(m[1], m[2]);
    if (row) photo = await sharp(row.data).resize(inner, inner, { fit: "cover" }).png().toBuffer();
  }
  if (!photo) {
    // Desenhado com a fonte embutida do Next: a imagem Docker não tem fontes instaladas.
    const letter = createElement(
      "div",
      { style: { width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: color, color: "#ffffff", fontSize: Math.round(inner * 0.5), fontWeight: 700 } },
      initialOf(opts.name),
    );
    photo = Buffer.from(await new ImageResponse(letter, { width: inner, height: inner }).arrayBuffer());
  }
  if (inner === size) return photo;
  return sharp({ create: { width: size, height: size, channels: 4, background: color } })
    .composite([{ input: photo, gravity: "center" }])
    .png()
    .toBuffer();
}
