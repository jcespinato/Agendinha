import { AddServiceForm, ServiceEditor } from "@/components/admin/BusinessEditor";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { getBusinessForAdmin } from "@/server/admin-business";
import { requireManagerPanel } from "@/server/context";

export const metadata = { title: "Serviços" };

export default async function ServicesPage() {
  const { tenant } = await requireManagerPanel();
  const biz = await getBusinessForAdmin(tenant.id);
  const list = biz?.services ?? [];
  return (
    <div className="space-y-4">
      <Card>
        <h1 className="font-display text-2xl font-semibold">{t("panel.nav.services")}</h1>
        <p className="mt-1 text-sm text-muted">{t("panelServices.hint")}</p>
        <div className="mt-4 space-y-2">
          {list.map((s) => (
            <ServiceEditor key={s.id} tenantId={tenant.id} svc={s} />
          ))}
        </div>
      </Card>
      <AddServiceForm tenantId={tenant.id} />
    </div>
  );
}
