import Link from "next/link";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge, Card, buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { adminSetStatusAction } from "@/server/actions/admin";
import { requireAdmin } from "@/server/context";
import { listTenants } from "@/server/tenants";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  await requireAdmin();
  const list = await listTenants();
  return (
    <AdminShell title={t("admin.title")}>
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
                  · {t("admin.columns.createdAt").toLowerCase()} {formatInZone(tn.createdAt, "dd/MM/yyyy")}
                </p>
              </div>
              <Badge tone={tn.status === "suspended" ? "danger" : tn.status === "active" ? "ok" : "neutral"}>
                {t(`tenantStatus.${tn.status}`)}
              </Badge>
              <div className="flex gap-2">
                <Link href={`/admin/negocios/${tn.id}`} className={buttonClass("secondary")}>
                  {t("adminBiz.manage")}
                </Link>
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
