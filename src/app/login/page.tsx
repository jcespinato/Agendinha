import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { t } from "@/i18n";
import { signupOpen } from "@/lib/site";
import { getSession } from "@/server/context";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSession()) redirect(next?.startsWith("/") ? next : "/app");
  return (
    <AuthShell title={t("auth.loginTitle")} footer={
        signupOpen() ? (
          <Link href="/cadastro" className="underline">{t("auth.noAccount")}</Link>
        ) : (
          <Link href="/" className="underline">{t("auth.knowProduct")}</Link>
        )
      }>
      <LoginForm next={next} />
    </AuthShell>
  );
}
