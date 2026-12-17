"use server";

import { z } from "zod";
import { hitRateLimit } from "../auth/rate-limit";
import { clientIp } from "../context";
import { GrowthError, submitReview } from "../growth";
import { publicTenant } from "../public-api";

/** Avaliação pública pelo link secreto que vai no WhatsApp depois do atendimento (RF-28). */
export async function submitReviewAction(slug: string, token: string, rating: number, comment: string): Promise<{ ok: boolean; error?: string }> {
  const ip = (await clientIp()) ?? "local";
  if (await hitRateLimit(`review:${ip}`, 20, 60 * 60_000)) return { ok: false, error: "Muitas tentativas." };
  try {
    const tenant = await publicTenant(z.string().max(60).parse(slug));
    await submitReview(tenant, z.string().max(80).parse(token), rating, comment.slice(0, 600));
    return { ok: true };
  } catch (err) {
    if (err instanceof GrowthError) return { ok: false, error: err.code };
    return { ok: false, error: "invalid" };
  }
}
