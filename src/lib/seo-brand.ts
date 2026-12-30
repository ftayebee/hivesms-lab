import "server-only";
import type { Metadata } from "next";
import { siteConfig } from "@/config/site";
import { getBrand, type Brand } from "@/lib/brand";
import { pageMetadata } from "@/lib/seo";

/**
 * Metadata for pages that also render on reseller domains (docs/26-white-label.md). On our own hosts
 * it is the normal pageMetadata(); on a reseller domain every name, description, preview tag and
 * link names the reseller only: no canonical or Open Graph URL pointing back at our domain, and the
 * page is kept out of search results.
 */
export async function authPageMetadata(opts: { title: string; description: string; path: string; noindex?: boolean }): Promise<Metadata> {
  const brand = await getBrand();
  if (!brand.isWhiteLabel) return pageMetadata(opts);
  return whiteLabelPageMetadata(brand, opts.title, opts.description);
}

export function whiteLabelPageMetadata(brand: Pick<Brand, "name" | "logoUrl">, title: string, description: string): Metadata {
  const text = description.replaceAll(siteConfig.name, brand.name);
  return {
    title,
    description: text,
    applicationName: brand.name,
    alternates: { canonical: null },
    openGraph: { title: `${title} | ${brand.name}`, description: text, siteName: brand.name, type: "website" },
    twitter: { card: "summary", title: `${title} | ${brand.name}`, description: text },
    robots: { index: false, follow: false },
    ...(brand.logoUrl ? { icons: { icon: brand.logoUrl } } : {}),
  };
}

/** Layout-level metadata for a reseller domain: replaces the root layout's name, description and preview tags. */
export function whiteLabelLayoutMetadata(brand: Pick<Brand, "name" | "logoUrl">, defaultTitle: string): Metadata {
  return {
    title: { default: defaultTitle, template: `%s | ${brand.name}` },
    description: `${brand.name}: SMS for businesses in Bangladesh.`,
    applicationName: brand.name,
    openGraph: { title: brand.name, siteName: brand.name, type: "website" },
    twitter: { card: "summary", title: brand.name },
    robots: { index: false, follow: false },
    ...(brand.logoUrl ? { icons: { icon: brand.logoUrl } } : {}),
  };
}
