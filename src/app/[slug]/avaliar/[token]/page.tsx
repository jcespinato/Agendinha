import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ReviewForm } from "@/components/booking/ReviewForm";
import { Card } from "@/components/ui";
import { t } from "@/i18n";
import { accentStyle } from "@/lib/color";
import { findReview } from "@/server/growth";
import { loadPublicPage } from "@/server/public-page";

export const metadata: Metadata = { title: "Avaliar atendimento", robots: { index: false } };

export default async function ReviewPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const data = await loadPublicPage(slug);
  if (data.kind !== "page") notFound();
  const { tenant } = data;
  const review = await findReview(tenant, token);
  return (
    <div style={accentStyle(tenant.primaryColor) as CSSProperties} className="min-h-dvh">
      <main className="mx-auto max-w-md space-y-4 px-5 py-10">
        <p className="font-display text-lg font-semibold">{tenant.name}</p>
        <h1 className="font-display text-3xl font-semibold">{t("growth.reviewTitle")}</h1>
        {!review ? (
          <Card>{t("growth.reviewInvalid")}</Card>
        ) : review.answeredAt ? (
          <Card>{t("growth.reviewAlready")}</Card>
        ) : (
          <>
            <p className="text-muted">{t("growth.reviewIntro", { nome: review.customerName.split(" ")[0], negocio: tenant.name })}</p>
            <ReviewForm slug={tenant.slug} token={token} />
          </>
        )}
      </main>
    </div>
  );
}
