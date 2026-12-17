import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handler, requireApiTenant } from "@/server/api";
import { getCustomer, updateCustomer } from "@/server/repo/customers";

type Ctx = { params: Promise<{ id: string }> };
const uuid = z.string().uuid();

/** GET /api/v1/customers/{id} */
export const GET = handler(async (req: Request, ctx: Ctx) => {
  const { tenantId } = await requireApiTenant(req);
  const id = uuid.safeParse((await ctx.params).id);
  const customer = id.success ? await getCustomer(tenantId, id.data) : null;
  if (!customer) throw new ApiError(404, "not_found", "Cliente não encontrado.");
  return NextResponse.json({ data: customer });
});

const patchBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().email().nullable(),
    notes: z.string().max(2000).nullable(),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    tags: z.array(z.string().max(30)).max(20),
  })
  .partial();

/** PATCH /api/v1/customers/{id} */
export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const { tenantId, session } = await requireApiTenant(req);
  const id = uuid.safeParse((await ctx.params).id);
  const body = patchBody.parse(await req.json());
  const updated = id.success ? await updateCustomer(tenantId, id.data, body, session.user.id) : null;
  if (!updated) throw new ApiError(404, "not_found", "Cliente não encontrado.");
  return NextResponse.json({ data: updated });
});
