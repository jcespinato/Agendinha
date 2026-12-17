import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces";
import "./globals.css";
import { t } from "@/i18n";

// Função (e não objeto) para ler APP_URL na hora da requisição: a imagem Docker é
// construída sem o domínio final. metadataBase deixa canonical e og:image absolutos.
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
    title: { default: t("brand.name"), template: `%s · ${t("brand.name")}` },
    description: t("brand.tagline"),
    applicationName: t("brand.name"),
    openGraph: { siteName: t("brand.name"), locale: "pt_BR", type: "website" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#faf6f0",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
