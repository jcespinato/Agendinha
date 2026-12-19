import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
// Fontes que o negócio pode escolher para os títulos (src/lib/fonts.ts)
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/nunito";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/dancing-script";
import "@fontsource-variable/lora";
import "@fontsource-variable/quicksand";
import "@fontsource/bebas-neue";
import "./globals.css";
import { themeScript } from "@/components/theme/theme-script";
import { t } from "@/i18n";

export const metadata: Metadata = {
  title: { default: t("brand.name"), template: `%s · ${t("brand.name")}` },
  description: t("brand.tagline"),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6fa" },
    { media: "(prefers-color-scheme: dark)", color: "#14151c" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // O script do tema altera data-theme antes da hidratação.
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
