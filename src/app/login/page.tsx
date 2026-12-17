import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { t } from "@/i18n";
import { getSession } from "@/server/context";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entre no painel do seu negócio.",
  alternates: { canonical: "/login" },
  robots: { index: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSession()) redirect(next?.startsWith("/") ? next : "/app");
  return (
    <AuthShell title={t("auth.loginTitle")} footer={<Link href="/cadastro" className="underline">{t("auth.noAccount")}</Link>}>
      <LoginForm next={next} />
    </AuthShell>
  );
}
