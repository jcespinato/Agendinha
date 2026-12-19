import { AccessForm, ProfessionalForm, RemoveProfessional } from "@/components/panel/TeamEditor";
import { Badge, Card, buttonClass } from "@/components/ui";
import { COMPANY } from "@/lib/company";
import { waLink } from "@/lib/phone";
import { t } from "@/i18n";
import { requireManagerPanel } from "@/server/context";
import { listServices } from "@/server/repo/catalog";
import { listTeam } from "@/server/team";

export const metadata = { title: "Equipe" };

export default async function TeamPage() {
  const { tenant, support } = await requireManagerPanel();
  const [team, services] = await Promise.all([listTeam(tenant.id), listServices(tenant.id)]);
  const svc = services.map((s) => ({ id: s.id, name: s.name }));
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold">{t("panel.nav.team")}</h1>
      {team.map((p) => (
        <details key={p.id} className="rounded-3xl border border-line bg-surface" data-testid="team-member">
          <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-5 py-3">
            {p.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photoUrl} alt="" className="size-10 rounded-full object-cover" />
            ) : (
              <span className="grid size-10 place-items-center rounded-full bg-accent-soft font-semibold">{p.name.charAt(0)}</span>
            )}
            <span className="flex-1 font-semibold">{p.name}</span>
            {p.active ? null : <Badge tone="warn">{t("team.inactive")}</Badge>}
            {p.commissionBps ? <span className="text-sm text-muted">{(p.commissionBps / 100).toLocaleString("pt-BR")}%</span> : null}
          </summary>
          <div className="space-y-6 border-t border-line p-5">
            <ProfessionalForm pro={p} services={svc} />
            <div className="border-t border-line pt-4">
              <h3 className="mb-2 font-semibold">{t("team.access")}</h3>
              <AccessForm pro={p} />
            </div>
            {support && team.length > 1 ? <RemoveProfessional id={p.id} name={p.name} /> : null}
          </div>
        </details>
      ))}
      {support ? (
        <Card>
          <h2 className="mb-3 font-display text-lg font-semibold">{t("team.add")}</h2>
          <ProfessionalForm services={svc} />
        </Card>
      ) : (
        <Card className="space-y-3" data-testid="team-add-contact">
          <h2 className="font-display text-lg font-semibold">{t("team.addTitle")}</h2>
          <p className="text-sm text-muted">{t("team.addContact")}</p>
          <a href={waLink(COMPANY.whatsapp, t("team.addMessage", { negocio: tenant.name }))} target="_blank" rel="noopener" className={buttonClass("primary")}>
            {t("team.addCta")}
          </a>
        </Card>
      )}
    </div>
  );
}
