import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { getBrand } from "@/lib/brand";

// Per request: a reseller domain gets a different answer (docs/26), so this must never be prerendered.
export const dynamic = "force-dynamic";

const PRIVATE = ["/dashboard", "/admin", "/api/", "/verify-email", "/reset-password", "/invite", "/onboarding"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  // A reseller domain (docs/26) only serves its customers' sign-in and dashboard: nothing to index, no link back to us.
  if ((await getBrand()).isWhiteLabel) return { rules: [{ userAgent: "*", disallow: "/" }] };
  const base = siteConfig.url.replace(/\/$/, "");
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      // Answer engines and AI assistants may read and cite the public site (GEO); private areas stay closed.
      { userAgent: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended", "Bingbot"], allow: ["/", "/llms.txt"], disallow: PRIVATE },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
