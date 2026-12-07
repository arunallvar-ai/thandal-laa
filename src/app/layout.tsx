import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Noto_Sans_Tamil, Plus_Jakarta_Sans } from "next/font/google";
import { getLang } from "@/lib/i18n/server";
import "./globals.css";

// Tamil-capable font is loaded alongside Latin so Tamil text never falls back to a tofu/boxed glyph.
const latin = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-latin", display: "swap" });
// Display face for headings and the wordmark (design system).
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", weight: ["700", "800"] });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-tamil", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Thandal Laa", template: "%s · Thandal Laa" },
  description: "Loan management and collection platform / கடன் மற்றும் வசூல் மேலாண்மை",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0E0F0E",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${latin.variable} ${display.variable} ${tamil.variable}`}>
      <body>{children}</body>
    </html>
  );
}
