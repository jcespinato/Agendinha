import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { ManageActions } from "@/components/booking/ManageActions";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Badge, Card } from "@/components/ui";
import { t } from "@/i18n";
import { accentStyle } from "@/lib/color";
import { waLink } from "@/lib/phone";
import { formatInZone, formatMoney } from "@/lib/time";
import { canChange, findByToken } from "@/server/booking";
import { loadPublicPage } from "@/server/public-page";

type Props = {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ remarcar?: string; remarcado?: string; cancelado?: string }>;
};

export const metadata: Metadata = { title: "Seu horário", robots: { index: false, follow: false } };

export default async function ManagePage({ params, searchParams }: Props) {
  const { slug, token } = await params;
  const sp = await searchParams;
  const data = await loadPublicPage(slug);
  if (data.kind !== "page") notFound();
  const { tenant } = data;
  const a = await findByToken(tenant, token);
  const style = accentStyle(tenant.primaryColor) as CSSProperties;
  if (!a) {
    return (
      <main style={style} className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="text-muted">{t("manage.notFound")}</p>
        <Link href={`/${tenant.slug}`} className="mt-4 inline-block text-accent-ink underline">{tenant.name}</Link>
      </main>
    );
  }
  const changeable = a.status !== "cancelled" && a.status !== "completed" && canChange(tenant, a.startsAt);
  const tz = tenant.timezone;
  const title = `${a.items.map((i) => i.name).join(" + ")} · ${tenant.name}`;
  const adv = tenant.cancelAdvanceMinutes;
  const hours = adv % 1440 === 0 ? (adv === 1440 ? "1 dia" : `${adv / 1440} dias`) : `${Math.round(adv / 60)}h`;

  return (
    <div style={style} className="min-h-dvh">
      <header className="mx-auto flex max-w-xl items-center justify-between px-5 pt-5">
        <Link href={`/${tenant.slug}`} className="font-display text-lg font-semibold">{tenant.name}</Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-5 pb-16 pt-6">
        <h1 className="font-display text-3xl font-semibold">{t("manage.title")}</h1>
        {sp.remarcado ? <p role="status" className="rounded-2xl bg-ok/10 px-4 py-3 text-sm text-ok">{t("manage.rescheduled")}</p> : null}
        {sp.cancelado ? <p role="status" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm">{t("manage.cancelled")}</p> : null}
        <Card className="space-y-2" >
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold first-letter:uppercase" data-testid="manage-when">{formatInZone(a.startsAt, "EEEE, d 'de' MMMM · HH:mm", tz)}</p>
            <Badge tone={a.status === "cancelled" ? "danger" : a.status === "pending" ? "warn" : "ok"}>{t(`status.${a.status}`)}</Badge>
          </div>
          <p className="text-sm text-muted">{a.items.map((i) => i.name).join(" + ")} · {t("booking.with", { nome: a.professionalName })}</p>
          <p className="text-sm font-semibold">{formatMoney(a.totalCents)}</p>
        </Card>

        {sp.remarcar && changeable ? (
          <section className="space-y-3">
            <h2 className="font-display text-xl font-semibold">{t("manage.rescheduleTitle")}</h2>
            <BookingFlow
              slug={tenant.slug}
              businessName={tenant.name}
              timezone={tz}
              allowMultiple={tenant.allowMultipleServices}
              services={data.services.filter((s) => a.items.some((i) => i.serviceId === s.id)).map((s) => ({ id: s.id, name: s.name, description: null, photoUrl: s.photoUrl, durationMinutes: s.durationMinutes, priceCents: s.priceCents, categoryName: s.categoryName }))}
              professionals={data.professionals.map((p) => ({ id: p.id, name: p.name, photoUrl: p.photoUrl, serviceIds: p.serviceIds }))}
              reschedule={{ token, serviceIds: a.items.map((i) => i.serviceId), professionalId: a.professionalId }}
            />
          </section>
        ) : a.status !== "cancelled" ? (
          <>
            <ManageActions slug={tenant.slug} token={token} canChange={changeable} title={title} start={a.startsAt.toISOString()} end={a.endsAt.toISOString()} />
            {!changeable && a.status !== "completed" ? <p className="text-sm text-muted">{t("manage.tooLate", { horas: hours })}</p> : null}
          </>
        ) : null}

        {tenant.whatsapp ? (
          <p className="text-center text-sm">
            <a className="text-accent-ink underline" href={waLink(tenant.whatsapp, `Olá! Sou ${a.customerName}, sobre meu horário de ${formatInZone(a.startsAt, "dd/MM 'às' HH:mm", tz)}.`)} target="_blank" rel="noopener">
              {t("public.whatsappQuestion")}
            </a>
          </p>
        ) : null}
      </main>
    </div>
  );
}
