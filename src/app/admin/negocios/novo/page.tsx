import { AdminShell } from "@/components/admin/AdminShell";
import { CreateBusinessForm } from "@/components/admin/CreateBusinessForm";
import { t } from "@/i18n";
import { requireAdmin } from "@/server/context";
import { planPrices } from "@/server/plan";

export const metadata = { title: "Novo empreendimento" };

export default async function NewBusinessPage() {
  await requireAdmin();
  return (
    <AdminShell title={t("adminBiz.newTitle")} back>
      <CreateBusinessForm prices={planPrices()} />
    </AdminShell>
  );
}
