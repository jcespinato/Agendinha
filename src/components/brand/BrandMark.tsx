import { t } from "@/i18n";

/** Marca da Mozzagenda: ícone de calendário + nome. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
        <rect width="32" height="32" rx="9" fill="#2F80FF" />
        <path d="M10 8v3M22 8v3" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        <rect x="7.5" y="10" width="17" height="14.5" rx="3.2" fill="none" stroke="#fff" strokeWidth="2.2" />
        <path d="M7.5 15h17" stroke="#fff" strokeWidth="2.2" />
        <circle cx="16" cy="19.6" r="1.9" fill="#fff" />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight">{t("brand.name")}</span>
    </span>
  );
}
