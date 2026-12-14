import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import { RegisterServiceWorker } from "@/components/register-sw";
import { isDemoMode } from "@/lib/demo";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
// Not preloaded: the browser fetches it only when there is Hindi to draw, so English pages stay light.
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: t("title"),
    description: t("description"),
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-180.png" },
  };
}

export const viewport: Viewport = { themeColor: "#0f766e" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const demo = isDemoMode() ? await getTranslations("demo") : null;
  return (
    <html lang={locale} className={`${inter.variable} ${devanagari.variable}`}>
      <body>
        {demo && (
          <p role="note" className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950">
            {demo("banner")}
          </p>
        )}
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
