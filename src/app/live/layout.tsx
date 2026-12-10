import type { Metadata } from "next";
import { BrandProvider } from "@/components/shared/brand-context";
import { BrandStyle } from "@/components/shared/brand-style";
import { SiteUnavailable } from "@/components/shared/site-unavailable";
import { I18nProvider } from "@/i18n/client";
import { getT } from "@/i18n/server";
import { getBrand } from "@/lib/brand";

// Shared live reports are private to whoever holds the link: never indexed.
export const metadata: Metadata = { title: { absolute: "Live campaign report" }, robots: { index: false, follow: false } };

export default async function LiveLayout({ children }: { children: React.ReactNode }) {
  const [{ locale }, brand] = await Promise.all([getT(), getBrand()]);
  if (brand.unavailable) return <SiteUnavailable host={brand.domain} />;
  return (
    <I18nProvider locale={locale}>
      <BrandProvider brand={brand}>
        <BrandStyle brand={brand} />
        <div lang={locale} className="min-h-dvh bg-surface">
          {children}
        </div>
      </BrandProvider>
    </I18nProvider>
  );
}
