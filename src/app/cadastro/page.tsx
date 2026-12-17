import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { t } from "@/i18n";

// Lê variáveis de ambiente em tempo de execução (preço, URL pública).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Criar conta",
  description: "Crie a agenda online do seu negócio em minutos, com teste grátis e sem cartão.",
  alternates: { canonical: "/cadastro" },
};

export default function SignupPage() {
  return (
    <AuthShell title={t("auth.signupTitle")} footer={<Link href="/login" className="underline">{t("auth.hasAccount")}</Link>}>
      <SignupForm baseUrl={process.env.APP_URL || "http://localhost:3000"} />
    </AuthShell>
  );
}
