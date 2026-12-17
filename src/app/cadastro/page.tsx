import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { buttonClass } from "@/components/ui";
import { t } from "@/i18n";
import { contactUrl, signupOpen } from "@/lib/site";

// Lê variáveis de ambiente em tempo de execução (cadastro aberto ou não, URL pública).
export const dynamic = "force-dynamic";

export const metadata = { title: "Criar conta" };

export default function SignupPage() {
  if (!signupOpen()) {
    return (
      <AuthShell title={t("signupClosed.title")} footer={<Link href="/login" className="underline">{t("auth.hasAccount")}</Link>}>
        <p>{t("signupClosed.text")}</p>
        <a href={contactUrl()} target="_blank" rel="noopener" className={buttonClass("primary", "mt-5 w-full")}>
          {t("signupClosed.cta")}
        </a>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("auth.signupTitle")} footer={<Link href="/login" className="underline">{t("auth.hasAccount")}</Link>}>
      <SignupForm baseUrl={process.env.APP_URL ?? "http://localhost:3000"} />
    </AuthShell>
  );
}
