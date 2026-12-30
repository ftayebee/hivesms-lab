import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getBrand } from "@/lib/brand";
import { solutions } from "@/content/marketing";
import { docPages } from "@/content/docs";

// Per request: a reseller domain gets a different answer (docs/26), so this must never be prerendered.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if ((await getBrand()).isWhiteLabel) return []; // reseller domains publish nothing (docs/26)
  const base = siteConfig.url.replace(/\/$/, "");
  const now = new Date();
  const pages: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
    ["/", 1, "weekly"],
    ["/features", 0.8, "monthly"],
    ["/bulk-sms", 0.9, "monthly"],
    ["/transactional-sms", 0.9, "monthly"],
    ["/promotional-sms", 0.8, "monthly"],
    ["/sms-api", 0.9, "monthly"],
    ["/pricing", 0.9, "weekly"],
    ["/solutions", 0.7, "monthly"],
    ["/about", 0.5, "yearly"],
    ["/contact", 0.6, "yearly"],
    ["/faq", 0.6, "monthly"],
    ["/docs", 0.8, "weekly"],
    ["/terms", 0.2, "yearly"],
    ["/privacy", 0.2, "yearly"],
    ["/refund-policy", 0.2, "yearly"],
    ["/report-abuse", 0.3, "yearly"],
    ["/register", 0.5, "yearly"],
    ["/login", 0.3, "yearly"],
  ];
  // Photos shown on each page, so image search can index them.
  const photos: Record<string, string[]> = {
    "/": ["entrepreneur", "panel", "reseller", "rider", "team"],
    "/bulk-sms": ["entrepreneur"],
    "/transactional-sms": ["otp"],
    "/promotional-sms": ["eid"],
    "/sms-api": ["developer"],
    "/features": ["panel"],
    "/about": ["team"],
    "/contact": ["support"],
    "/solutions": ["rider"],
  };
  const images = (p: string) => photos[p]?.map((n) => `${base}/images/marketing/smsflow-${n}.webp`);
  return [
    ...pages.map(([p, priority, changeFrequency]) => ({ url: `${base}${p}`, lastModified: now, changeFrequency, priority, images: images(p) })),
    ...solutions.map((s) => ({ url: `${base}/solutions/${s.slug}`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...docPages.filter((d) => d.slug).map((d) => ({ url: `${base}/docs/${d.slug}`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
