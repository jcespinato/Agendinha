import { z } from "zod";
import { ApiError, handler } from "@/server/api";
import { loadImage } from "@/server/media";

type Ctx = { params: Promise<{ tenantId: string; mediaId: string }> };

/** GET /api/v1/media/{tenantId}/{mediaId}: fotos públicas do negócio (logo, capa, serviços). */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  const ids = z.object({ tenantId: z.string().uuid(), mediaId: z.string().uuid() }).safeParse(p);
  const img = ids.success ? await loadImage(ids.data.tenantId, ids.data.mediaId) : null;
  if (!img) throw new ApiError(404, "not_found", "Imagem não encontrada.");
  return new Response(new Uint8Array(img.data), {
    headers: {
      "Content-Type": img.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
