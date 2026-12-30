import type { Metadata } from "next";
import { siteConfig } from "@/config/site";

/** Unique, complete metadata for a public page (canonical URL, Open Graph, Twitter card). */
export function pageMetadata({ title, description, path, noindex }: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: `${title} | ${siteConfig.name}`, description, url: path, siteName: siteConfig.name, type: "website", locale: siteConfig.locale },
    twitter: { card: "summary_large_image", title: `${title} | ${siteConfig.name}`, description },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${siteConfig.url}${it.path}` })),
  };
}

/** The operating business, for every public page. Contact values come from siteConfig. */
export function organizationJsonLd() {
  const c = siteConfig.contact;
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteConfig.url}/#organization`,
    name: siteConfig.name,
    url: siteConfig.url,
    logo: `${siteConfig.url}/brand/smsflow-mark.png`,
    description: siteConfig.description,
    areaServed: { "@type": "Country", name: "Bangladesh" },
    knowsLanguage: ["en", "bn"],
    contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: c.supportEmail, areaServed: "BD", availableLanguage: ["English", "Bengali"] }],
    sameAs: Object.values(siteConfig.social).filter(Boolean),
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteConfig.url}/#website`,
    name: siteConfig.name,
    url: siteConfig.url,
    inLanguage: "en-BD",
    publisher: { "@id": `${siteConfig.url}/#organization` },
  };
}

/** A product page described as a service offered in Bangladesh, priced in BDT. */
export function serviceJsonLd({ name, description, path, serviceType }: { name: string; description: string; path: string; serviceType: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    serviceType,
    description,
    url: `${siteConfig.url}${path}`,
    provider: { "@id": `${siteConfig.url}/#organization` },
    areaServed: { "@type": "Country", name: "Bangladesh" },
    availableLanguage: ["English", "Bengali"],
    offers: { "@type": "Offer", priceCurrency: "BDT", url: `${siteConfig.url}/pricing`, description: "Pay per SMS segment from a prepaid BDT wallet." },
  };
}
