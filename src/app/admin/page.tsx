import Link from "next/link";
import { CreateTenantForm } from "@/components/admin/CreateTenantForm";
import { Badge, Card, buttonClass } from "@/components/ui";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { t } from "@/i18n";
import { formatInZone } from "@/lib/time";
import { adminSetStatusAction } from "@/server/actions/admin";
import { logoutAction } from "@/server/actions/auth";
import { requireAdmin } from "@/server/context";
import { listTenants } from "@/server/tenants";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  await requireAdmin();
  const list = await listTenants();
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-semibold">{t("admin.title")}</h1>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <form action={logoutAction}>
            <button className={buttonClass("ghost")}>{t("auth.logout")}</button>
          </form>
        </div>
      </header>

      <Card>
        <h2 className="font-display text-xl font-semibold">
          {t("admin.tenants")} ({list.length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="tenant-table">
            <thead className="text-muted">
              <tr>
                <th className="py-2 pr-3 font-medium">{t("admin.columns.name")}</th>
                <th className="py-2 pr-3 font-medium">{t("admin.columns.slug")}</th>
                <th className="py-2 pr-3 font-medium">{t("admin.columns.status")}</th>
                <th className="py-2 pr-3 font-medium">{t("admin.columns.createdAt")}</th>
                <th className="py-2 font-medium">{t("admin.columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((tn) => (
                <tr key={tn.id}>
                  <td className="py-3 pr-3 font-medium">{tn.name}</td>
                  <td className="py-3 pr-3">
                    <Link className="underline" href={`/${tn.slug}`}>
                      /{tn.slug}
                    </Link>
                  </td>
                  <td className="py-3 pr-3">
                    <Badge tone={tn.status === "suspended" ? "danger" : tn.status === "active" ? "ok" : "neutral"}>
                      {t(`tenantStatus.${tn.status}`)}
                    </Badge>
                  </td>
                  <td className="py-3 pr-3">{formatInZone(tn.createdAt, "dd/MM/yyyy")}</td>
                  <td className="py-3">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 font-display text-xl font-semibold">{t("admin.newTenant")}</h2>
        <CreateTenantForm />
      </Card>
    </main>
  );
}
