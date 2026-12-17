"use server";

import { redirect } from "next/navigation";
import { setActiveTenant } from "../auth/session";
import { requireUser } from "../context";
import { listUserMemberships } from "../tenants";

export async function chooseTenantAction(form: FormData): Promise<void> {
  const session = await requireUser();
  const tenantId = String(form.get("tenantId") ?? "");
  const list = await listUserMemberships(session.user.id);
  if (!list.some((m) => m.tenantId === tenantId)) redirect("/app/escolher");
  await setActiveTenant(session.sessionId, tenantId);
  redirect("/app");
}
