import Link from "next/link";
import { t } from "@/i18n";
import { COMPANY } from "@/lib/company";
import { waLink } from "@/lib/phone";
import { MozzaLogo } from "./MozzaLogo";

/** Rodapé com os dados da empresa: página inicial, termos e privacidade. */
export function CompanyFooter() {
  return (
    <footer className="border-t border-line px-5 py-10 text-sm text-muted" data-testid="company-footer">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 text-center">
        <a href={COMPANY.site} target="_blank" rel="noopener" aria-label={t("company.madeBy")} className="flex items-center gap-2 text-foreground">
          <span className="text-xs text-muted">{t("company.madeByShort")}</span>
          <MozzaLogo className="h-4 w-auto" />
        </a>
        <p>
          {COMPANY.legalName} · {t("company.cnpj")} {COMPANY.cnpj}
        </p>
        <p className="flex flex-wrap justify-center gap-x-3 gap-y-1">
          <a href={waLink(COMPANY.whatsapp, t("company.hello"))} target="_blank" rel="noopener" className="underline">
            WhatsApp {COMPANY.phone}
          </a>
          <a href={`mailto:${COMPANY.email}`} className="underline">{COMPANY.email}</a>
          <a href={`https://www.instagram.com/${COMPANY.instagram}/`} target="_blank" rel="noopener" className="underline">@{COMPANY.instagram}</a>
        </p>
        <p className="flex gap-3">
          <Link href="/termos" className="underline">{t("legal.terms")}</Link>
          <Link href="/privacidade" className="underline">{t("legal.privacy")}</Link>
        </p>
      </div>
    </footer>
  );
}

/** Marca discreta "Mozzagenda · por Mozzatech" para rodapés de página de negócio, login e painel. */
export function PoweredBy({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-1.5 text-xs text-muted ${className}`} data-testid="powered-by">
      {t("brand.name")} · {t("company.madeByShort")}
      <MozzaLogo className="h-3 w-auto text-foreground/70" />
    </Link>
  );
}
