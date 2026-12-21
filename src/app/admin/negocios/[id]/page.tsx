import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AdminShell } from "@/components/admin/AdminShell";
import { AddServiceForm, ProfileEditor, ServiceEditor } from "@/components/admin/BusinessEditor";
import { CopyLink } from "@/components/admin/CopyLink";
import { Alert, Badge, Card } from "@/components/ui";
import { t } from "@/i18n";
import { getBusinessForAdmin } from "@/server/admin-business";
import { requireAdmin } from "@/server/context";
import { cancelDeletionAction, markInvoicePaidAction, requestDeletionAction } from "@/server/actions/billing";
import { adminSetPlanAction } from "@/server/actions/admin";
import { PlanSelect } from "@/components/admin/fields";
import { planOf, planPrices } from "@/server/plan";
import { ensureSubscription, listInvoices } from "@/server/billing";
import { formatInZone, formatMoney } from "@/lib/time";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "Gerenciar empreendimento" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ criado?: string }> };

export default async function ManageBusinessPage({ params, searchParams }: Props) {
  await requireAdmin();
  const id = z.string().uuid().safeParse((await params).id);
  const data = id.success ? await getBusinessForAdmin(id.data) : null;
  if (!data) notFound();
  const { tenant, services } = data;
  const created = (await searchParams).criado === "1";
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const url = `${base}/${tenant.slug}`;
  const sub = await ensureSubscription(tenant);
  const invs = await listInvoices(tenant.id);

  return (
    <AdminShell title={tenant.name} back>
      {created ? <Alert tone="ok">{t("adminBiz.created")}</Alert> : null}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{t("adminBiz.publicLink")}</p>
          <Link href={`/${tenant.slug}`} target="_blank" className="break-all font-medium text-accent-ink underline">
            {url.replace(/^https?:\/\//, "")}
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <Badge>{t(`tenantStatus.${tenant.status}`)}</Badge>
          <CopyLink url={url} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-display text-xl font-semibold">{t("adminBiz.sectionBusiness")}</h2>
        <ProfileEditor
          biz={{
            id: tenant.id,
            name: tenant.name,
            whatsapp: tenant.whatsapp,
            primaryColor: tenant.primaryColor,
            about: tenant.about,
            addressLine: tenant.addressLine,
            city: tenant.city,
            state: tenant.state,
            instagram: tenant.instagram,
            logoUrl: tenant.logoUrl,
          }}
        />
      </Card>

      <Card>
        <h2 className="mb-4 font-display text-xl font-semibold">
          {t("adminBiz.sectionServices")} ({services.length})
        </h2>
        {services.length === 0 ? <p className="text-muted">{t("adminBiz.noServices")}</p> : null}
        <div className="space-y-3">
          {services.map((s) => (
            <ServiceEditor
              key={s.id}
              tenantId={tenant.id}
              svc={{
                id: s.id,
                name: s.name,
                category: s.category,
                description: s.description,
                durationMinutes: s.durationMinutes,
                priceCents: s.priceCents,
                photoUrl: s.photoUrl,
                active: s.active,
              }}
            />
          ))}
        </div>
      </Card>

      <AddServiceForm tenantId={tenant.id} />
      <Card className="space-y-3" >
        <h2 className="font-display text-xl font-semibold">{t("adminOps.invoices")}</h2>
        <form action={adminSetPlanAction} className="flex flex-wrap items-end gap-2" data-testid="plan-form">
          <input type="hidden" name="tenantId" value={tenant.id} />
          <label className="min-w-0 flex-1 text-sm font-medium">
            {t("plans.label")}
            <PlanSelect defaultValue={planOf(tenant)} prices={planPrices()} />
          </label>
          <button className={buttonClass("secondary")}>{t("plans.change")}</button>
        </form>
        <p className="text-sm text-muted">
          {t(`plans.name.${planOf(tenant)}`)} · {formatMoney(sub.priceCents)} · {t("adminOps.paidUntil", { data: formatInZone(sub.currentPeriodEnd, "dd/MM/yyyy") })} · {t(`tenantStatus.${tenant.status}`)}
        </p>
        {invs.length === 0 ? <p className="text-sm text-muted">{t("billing.none")}</p> : null}
        <ul className="divide-y divide-line text-sm" data-testid="admin-invoices">
          {invs.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {i.dueDate.split("-").reverse().join("/")} · {formatMoney(i.amountCents)} · {t(`billing.status.${i.status as "open"}`)}
              </span>
              {i.status === "open" ? (
                <form action={markInvoicePaidAction}>
                  <input type="hidden" name="invoiceId" value={i.id} />
                  <button className={buttonClass("secondary")}>{t("adminOps.markPaid")}</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="space-y-3" >
        <h2 className="font-display text-xl font-semibold">{t("adminOps.delete")}</h2>
        <p className="text-sm text-muted">{t("adminOps.deleteHint")}</p>
        <form action={tenant.deletionRequestedAt ? cancelDeletionAction : requestDeletionAction}>
          <input type="hidden" name="tenantId" value={tenant.id} />
          <button className={buttonClass(tenant.deletionRequestedAt ? "secondary" : "danger")}>{tenant.deletionRequestedAt ? t("adminOps.cancelDelete") : t("adminOps.delete")}</button>
        </form>
      </Card>
    </AdminShell>
  );
}
