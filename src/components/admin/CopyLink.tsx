"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { t } from "@/i18n";

export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          /* sem permissão de área de transferência */
        }
      }}
    >
      {done ? t("adminBiz.copied") : t("adminBiz.copyLink")}
    </Button>
  );
}
