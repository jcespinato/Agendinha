"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Card, cx } from "@/components/ui";
import { t } from "@/i18n";
import { submitReviewAction } from "@/server/actions/review";

export function ReviewForm({ slug, token }: { slug: string; token: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [pending, start] = useTransition();
  if (state === "done") return <Card className="text-center text-lg" data-testid="review-done">{t("growth.reviewThanks")}</Card>;
  return (
    <Card className="space-y-4">
      {state === "error" ? <Alert>{t("growth.reviewAlready")}</Alert> : null}
      <div className="flex justify-center gap-2" role="radiogroup" aria-label={t("growth.reviewTitle")}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={t("growth.stars", { n })}
            onClick={() => setRating(n)}
            className={cx("size-12 text-4xl leading-none", n <= rating ? "text-accent-ink" : "text-line")}
          >
            ★
          </button>
        ))}
      </div>
      <label className="block space-y-1.5 text-sm">
        <span>{t("growth.reviewComment")}</span>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} rows={3} className="block w-full rounded-2xl border border-line bg-surface p-3" />
      </label>
      <Button className="w-full" disabled={!rating || pending} onClick={() => start(async () => setState((await submitReviewAction(slug, token, rating, comment)).ok ? "done" : "error"))} data-testid="review-send">
        {t("growth.reviewSend")}
      </Button>
    </Card>
  );
}
