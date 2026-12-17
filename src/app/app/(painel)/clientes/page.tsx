import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { requirePanel } from "@/server/context";
import { listCustomers } from "@/server/repo/customers";

export const metadata = { title: "Clientes" };

export default async function CustomersPage() {
  const { tenant } = await requirePanel();
  const list = await listCustomers(tenant.id, { limit: 500 });
  return (
    <Card>
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.customers")}</h1>
      <ul className="mt-3 divide-y divide-line" data-testid="customer-list">
        {list.map((c) => (
          <li key={c.id} className="py-3">
            <p className="font-medium">{c.name}</p>
            <p className="text-sm text-muted">{formatPhone(c.phone)}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
