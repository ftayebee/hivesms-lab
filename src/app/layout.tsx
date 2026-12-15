import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Hind_Siliguri, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/toaster";
import { siteConfig } from "@/config/site";
import { PANEL_THEME_SCRIPT } from "@/components/shared/panel-theme-script";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
const bangla = Hind_Siliguri({ variable: "--font-bangla", subsets: ["bengali"], weight: ["400", "500", "600", "700"], display: "swap" });
// The admin panel and dashboard faces (globals.css, html:has([data-panel])). Not preloaded: the
// marketing pages never use them.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap", preload: false });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: `${siteConfig.name}: SMS gateway and bulk SMS platform for Bangladesh`, template: `%s | ${siteConfig.name}` },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: { type: "website", siteName: siteConfig.name, locale: siteConfig.locale },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme is set before paint by the script below (the panels' light/dark choice, see
    // panel-theme.tsx); only the admin panel and dashboard read it.
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} ${bangla.variable} ${inter.variable} ${jakarta.variable} antialiased`}>
      <head>
        {/* text/plain on the client: the script runs once, before paint, and React does not warn about it. */}
        <script
          type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: PANEL_THEME_SCRIPT }}
        />
      </head>
      <body className="min-h-dvh bg-background font-sans text-foreground">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
