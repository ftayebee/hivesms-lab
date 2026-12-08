import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

const PRIVATE = ["/dashboard", "/admin", "/api/", "/verify-email", "/reset-password", "/invite", "/onboarding"];

export default function robots(): MetadataRoute.Robots {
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
