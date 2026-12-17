import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import Link from "next/link";
import { Badge, Card, buttonClass } from "@/components/ui";
import { withTenant } from "@/db/client";
import { appointments, customers } from "@/db/schema";
import { t } from "@/i18n";
import { env } from "@/lib/env";
import { formatPhone, waLink } from "@/lib/phone";
import { dateRange } from "@/lib/slots";
import { formatInZone, localDateKey, zonedDateTimeToUtc } from "@/lib/time";
import { requireManagerPanel } from "@/server/context";

export const metadata = { title: "Desmarcaram e faltaram" };

export default async function CancellationsPage() {
  const { tenant } = await requireManagerPanel();
  const tz = tenant.timezone;
  const since = zonedDateTimeToUtc(dateRange(localDateKey(new Date(), tz), 1)[0], 0, tz);
  const from = new Date(since.getTime() - 60 * 864e5);
  const rows = await withTenant(tenant.id, (tx) =>
    tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        status: appointments.status,
        cancelledAt: appointments.cancelledAt,
        cancelReason: appointments.cancelReason,
        customerId: customers.id,
        name: customers.name,
        phone: customers.phone,
      })
      .from(appointments)
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(isNull(appointments.deletedAt), inArray(appointments.status, ["cancelled", "no_show"]), gte(appointments.startsAt, from)))
      .orderBy(desc(appointments.startsAt))
      .limit(300),
  );
  const link = `${env().APP_URL.replace(/\/$/, "")}/${tenant.slug}`;
  const noShows = rows.filter((r) => r.status === "no_show").length;
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.cancellations")}</h1>
      <p className="text-sm text-muted">{t("cancellations.summary", { cancelados: rows.length - noShows, faltas: noShows })}</p>
      <Card className="p-0">
        {rows.length === 0 ? <p className="p-5 text-sm text-muted">{t("cancellations.none")}</p> : null}
        <ul className="divide-y divide-line" data-testid="cancellation-list">
          {rows.map((r) => {
            const hours = r.cancelledAt ? Math.round((r.startsAt.getTime() - r.cancelledAt.getTime()) / 3600_000) : null;
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-medium">
                    <Link href={`/app/clientes/${r.customerId}`} className="underline">{r.name}</Link>
                    <Badge tone="danger">{t(`status.${r.status}`)}</Badge>
                  </span>
                  <span className="block text-muted">
                    {formatInZone(r.startsAt, "EEE dd/MM HH:mm", tz)} · {formatPhone(r.phone)}
                    {hours !== null ? ` · ${hours >= 0 ? t("cancellations.advance", { horas: hours }) : t("cancellations.after")}` : ""}
                  </span>
                  {r.cancelReason ? <span className="block text-muted">“{r.cancelReason}”</span> : null}
                </span>
                <a className={buttonClass("secondary")} href={waLink(r.phone, t("cancellations.message", { cliente: r.name.split(" ")[0], link }))} target="_blank" rel="noopener">
                  {t("cancellations.reschedule")}
                </a>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
