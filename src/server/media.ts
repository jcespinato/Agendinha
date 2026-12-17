import { and, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { withTenant, type Tx } from "@/db/client";
import { media } from "@/db/schema";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/heic", "image/heif"]);

const SIZES = {
  logo: { width: 400, height: 400, fit: "cover" as const },
  cover: { width: 1600, height: 900, fit: "inside" as const },
  service: { width: 800, height: 800, fit: "cover" as const },
};
export type ImageKind = keyof typeof SIZES;

export class ImageError extends Error {
  constructor(public readonly reason: "too_big" | "not_image") {
    super(reason);
  }
}

/** Arquivo vazio de um <input type=file> não preenchido. */
export function isEmptyFile(f: FormDataEntryValue | null | undefined): boolean {
  return !f || typeof f === "string" || f.size === 0;
}

/** Redimensiona para WebP (sem metadados/EXIF, girando conforme a câmera). */
export async function processImage(file: File, kind: ImageKind) {
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageError("too_big");
  if (file.type && !ACCEPTED.has(file.type)) throw new ImageError("not_image");
  const input = Buffer.from(await file.arrayBuffer());
  try {
    const { width, height, fit } = SIZES[kind];
    const { data, info } = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width, height, fit, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageError("not_image");
  }
}

export function mediaUrl(tenantId: string, mediaId: string): string {
  return `/api/v1/media/${tenantId}/${mediaId}`;
}

/** Grava a imagem do negócio (deve rodar dentro de withTenant) e devolve a URL pública. */
export async function storeImage(tx: Tx, tenantId: string, file: File, kind: ImageKind): Promise<string> {
  const img = await processImage(file, kind);
  const [row] = await tx
    .insert(media)
    .values({ tenantId, contentType: "image/webp", width: img.width, height: img.height, sizeBytes: img.data.length, data: img.data })
    .returning({ id: media.id });
  return mediaUrl(tenantId, row.id);
}

export async function loadImage(tenantId: string, mediaId: string) {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ contentType: media.contentType, data: media.data })
      .from(media)
      .where(and(eq(media.id, mediaId), isNull(media.deletedAt)))
      .limit(1),
  );
  return row ?? null;
}
