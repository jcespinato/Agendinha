import Link from "next/link";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { chooseTenantAction } from "@/server/actions/panel";
import { requireUser } from "@/server/context";
import { listUserMemberships } from "@/server/tenants";

export const metadata = { title: "Escolher negócio" };

export default async function ChooseTenantPage() {
  const session = await requireUser();
  const list = await listUserMemberships(session.user.id);
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <h1 className="font-display text-3xl font-semibold">{t("panel.chooseBusiness")}</h1>
      <div className="mt-6 space-y-3">
        {list.length === 0 ? (
          <Card>
            <p>{t("panel.noBusiness")}</p>
            {session.user.isPlatformAdmin ? (
              <Link className="mt-3 inline-block underline" href="/admin">
                {t("admin.title")}
              </Link>
            ) : null}
          </Card>
        ) : (
          list.map((m) => (
            <form key={m.tenantId} action={chooseTenantAction}>
              <input type="hidden" name="tenantId" value={m.tenantId} />
              <button className="w-full rounded-3xl border border-line bg-surface p-5 text-left hover:border-accent" type="submit">
                <span className="block font-semibold">{m.name}</span>
                <span className="text-sm text-muted">/{m.slug}</span>
              </button>
            </form>
          ))
        )}
      </div>
    </main>
  );
}
