import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { t } from "@/i18n";
import { requireUser } from "@/server/context";

export const metadata = { title: "Trocar senha" };

export default async function ChangePasswordPage() {
  const session = await requireUser("/app/senha");
  const forced = session.user.mustChangePassword;
  return (
    <AuthShell
      title={forced ? t("password.forcedTitle") : t("password.title")}
      footer={forced ? null : <Link href="/app" className="underline">{t("password.back")}</Link>}
    >
      <p className="mb-4 text-sm text-muted" data-testid="password-intro">
        {forced ? t("password.forcedIntro", { nome: session.user.name.split(" ")[0] }) : t("password.intro")}
      </p>
      <ChangePasswordForm forced={forced} />
    </AuthShell>
  );
}
