import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/sora";
import "./globals.css";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME}: rule-based crypto futures trading`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["crypto futures bot", "Binance futures signals", "trend following", "backtest", "risk management", "paper trading", "crypto trading Pakistan"],
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US", url: "/", title: `${SITE_NAME}: rule-based crypto futures trading`, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: `${SITE_NAME}: rule-based crypto futures trading`, description: SITE_DESCRIPTION },
  // Public pages are indexable. The signed-in app, the sign-in page and the API set noindex themselves.
  robots: { index: true, follow: true },
  formatDetection: { telephone: false, email: false, address: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#06080f" };

const THEME_INIT = `try{var e=document.documentElement,t=localStorage.getItem('theme'),d=localStorage.getItem('density');if(t)e.dataset.theme=t;if(d)e.dataset.density=d}catch(_){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body>{children}</body>
    </html>
  );
}
