import Link from "next/link";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge, Card, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { adminSetStatusAction } from "@/server/actions/admin";
import { requireAdmin } from "@/server/context";
import { listTenants } from "@/server/tenants";
import { runCycleAction, startSupportAction } from "@/server/actions/billing";
import { DELETE_AFTER_DAYS, messagesLast30, platformMetrics } from "@/server/billing";
import { formatMoney } from "@/lib/time";

export const metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ ciclo?: string }> }) {
  await requireAdmin();
  const list = await listTenants();
  const m = await platformMetrics();
  const msgs = await messagesLast30(list.map((x) => x.id));
  const cycle = (await searchParams).ciclo?.split("-");
  return (
    <AdminShell title={t("admin.title")}>
      <Card className="space-y-3" >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">{t("adminOps.metrics")}</h2>
          <form action={runCycleAction}>
            <button className={buttonClass("ghost")}>{t("adminOps.runCycle")}</button>
          </form>
        </div>
        {cycle ? <p className="text-sm text-muted">{t("adminOps.cycleDone", { faturas: cycle[0], inadimplentes: cycle[1], bloqueados: cycle[2] })}</p> : null}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="platform-metrics">
          {[
            [t("adminOps.active"), String(m.active)],
            [t("adminOps.trial"), String(m.trial)],
            [t("adminOps.pastDue"), String(m.pastDue)],
            [t("adminOps.suspended"), String(m.suspended)],
            [t("adminOps.mrr"), formatMoney(m.mrrCents)],
            [t("adminOps.churn"), `${(m.churn30 * 100).toFixed(1).replace(".", ",")}%`],
            [t("adminOps.received"), formatMoney(m.received30Cents)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-accent-soft p-3">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-display text-lg font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">
          {t("admin.tenants")} ({list.length})
        </h2>
        <Link href="/admin/negocios/novo" className={buttonClass("primary")}>
          + {t("adminBiz.newCta")}
        </Link>
      </div>

      <ul className="space-y-3" data-testid="tenant-table">
        {list.map((tn) => (
          <li key={tn.id} data-testid="tenant-item">
            <Card className="flex flex-wrap items-center gap-4 p-4">
              {tn.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={tn.logoUrl} alt="" className="size-12 rounded-full object-cover" />
              ) : (
                <span
                  aria-hidden
                  className="grid size-12 place-items-center rounded-full font-display text-lg text-white"
                  style={{ background: tn.primaryColor }}
                >
                  {tn.name.charAt(0)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{tn.name}</p>
                <p className="text-sm text-muted">
                  <Link className="underline" href={`/${tn.slug}`} target="_blank">
                    /{tn.slug}
                  </Link>{" "}
                  · {t("admin.columns.createdAt").toLowerCase()} {formatInZone(tn.createdAt, "dd/MM/yyyy")} · {t("adminOps.messages", { n: msgs.get(tn.id) ?? 0 })}
                  {tn.deletionRequestedAt ? ` · ${t("adminOps.deletionOn", { data: formatInZone(new Date(tn.deletionRequestedAt.getTime() + DELETE_AFTER_DAYS * 864e5), "dd/MM/yyyy") })}` : ""}
                </p>
              </div>
              <Badge tone={tn.status === "suspended" ? "danger" : tn.status === "active" ? "ok" : "neutral"}>
                {t(`tenantStatus.${tn.status}`)}
              </Badge>
              <div className="flex gap-2">
                <Link href={`/admin/negocios/${tn.id}`} className={buttonClass("secondary")}>
                  {t("adminBiz.manage")}
                </Link>
                <form action={startSupportAction}>
                  <input type="hidden" name="tenantId" value={tn.id} />
                  <button className={buttonClass("ghost")}>{t("adminOps.support")}</button>
                </form>
                <form action={adminSetStatusAction}>
                  <input type="hidden" name="tenantId" value={tn.id} />
                  {tn.status === "suspended" ? (
                    <button name="status" value="active" className={buttonClass("secondary")}>
                      {t("admin.reactivate")}
                    </button>
                  ) : (
                    <button name="status" value="suspended" className={buttonClass("danger")}>
                      {t("admin.suspend")}
                    </button>
                  )}
                </form>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
