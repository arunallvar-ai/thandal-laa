import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Sans_Tamil } from "next/font/google";
import { getLang } from "@/lib/i18n/server";
import "./globals.css";

// Tamil-capable font is loaded alongside Latin so Tamil text never falls back to a tofu/boxed glyph.
const latin = Noto_Sans({ subsets: ["latin"], variable: "--font-latin", display: "swap" });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-tamil", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Thandal Laa", template: "%s · Thandal Laa" },
  description: "Loan management and collection platform / கடன் மற்றும் வசூல் மேலாண்மை",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f766e",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${latin.variable} ${tamil.variable}`}>
      <body>{children}</body>
    </html>
  );
}
