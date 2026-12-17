import Link from "next/link";
import { t } from "@/i18n";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center">
      <p className="font-display text-2xl">{t("public.notFound")}</p>
      <Link href="/" className="mt-4 inline-block underline">
        {t("brand.name")}
      </Link>
    </main>
  );
}
