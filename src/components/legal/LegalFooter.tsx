import Link from "next/link";
import { EMPRESA, empresaPendente } from "@/config/empresa";
import { t } from "@/i18n";
import { cx } from "@/components/ui";

/**
 * Links discretos para Privacidade, Termos e Cookies + identificação da empresa.
 * A linha de razão social/CNPJ/endereço só aparece depois de preenchida em src/config/empresa.ts.
 */
export function LegalLinks({ className }: { className?: string }) {
  const links = [
    { href: "/privacidade", label: t("legal.privacy") },
    { href: "/termos", label: t("legal.terms") },
    { href: "/cookies", label: t("legal.cookies") },
  ];
  return (
    <div className={cx("text-xs text-muted", className)}>
      <nav aria-label={t("legal.nav")}>
        <ul className="flex flex-wrap justify-center gap-x-1">
          {links.map((l, i) => (
            <li key={l.href}>
              {i > 0 ? <span aria-hidden> · </span> : null}
              <Link href={l.href} className="underline-offset-2 hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {empresaPendente() ? null : (
        <p className="mt-1">
          {t("legal.company", { razao: EMPRESA.razaoSocial, cnpj: EMPRESA.cnpj, endereco: EMPRESA.endereco })}
        </p>
      )}
    </div>
  );
}

/** Rodapé para páginas que ainda não tinham rodapé (venda, login, cadastro). */
export function LegalFooter() {
  return (
    <footer className="mt-auto pt-10">
      <LegalLinks className="text-center" />
    </footer>
  );
}
