import { ProductEditor } from "@/components/panel/Products";
import { t } from "@/i18n";
import { requireManagerPanel } from "@/server/context";
import { listProducts } from "@/server/finance";

export const metadata = { title: "Produtos" };

export default async function ProductsPage() {
  const { tenant } = await requireManagerPanel();
  const list = await listProducts(tenant.id);
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.products")}</h1>
      <p className="text-sm text-muted">{t("productsPage.hint")}</p>
      <ProductEditor />
      {list.length === 0 ? <p className="text-sm text-muted">{t("productsPage.none")}</p> : null}
      {list.map((p) => (
        <ProductEditor key={p.id} p={p} />
      ))}
    </div>
  );
}
