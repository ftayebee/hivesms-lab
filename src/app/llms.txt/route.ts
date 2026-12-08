import { siteConfig } from "@/config/site";
import { allFaqs, solutions } from "@/content/marketing";

/**
 * /llms.txt: a plain-Markdown map of the public site for AI assistants and answer engines (GEO).
 * Built from the same content as the pages, so it never drifts from them.
 */
export const dynamic = "force-static";

export function GET() {
  const base = siteConfig.url.replace(/\/$/, "");
  const link = (title: string, path: string, note: string) => `- [${title}](${base}${path}): ${note}`;
  const body = [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    "Key facts:",
    "- Country: Bangladesh. Currency: BDT. Time zone: Asia/Dhaka.",
    "- Pricing: prepaid wallet, pay per SMS segment, VAT shown separately. No code needed: every account gets a web panel.",
    "- Languages: English and Bangla (Unicode) messages.",
    "- Products: bulk SMS campaigns, transactional SMS (OTP and alerts), promotional SMS to opted-in contacts, a REST SMS API, and white-label reselling on your own domain.",
    "",
    "## Products",
    link("Bulk SMS", "/bulk-sms", "send one campaign to thousands of contacts from the panel, with cost preview and scheduling"),
    link("Transactional SMS", "/transactional-sms", "OTPs, alerts and confirmations sent through the API"),
    link("Promotional SMS", "/promotional-sms", "offers to opted-in contacts with opt-out handling"),
    link("SMS API", "/sms-api", "versioned REST API with scoped keys, idempotent sends and signed webhooks"),
    link("Features", "/features", "everything in the platform"),
    link("Pricing", "/pricing", "per-segment rates in BDT and how billing works"),
    "",
    "## Solutions",
    ...solutions.map((s) => link(s.name, `/solutions/${s.slug}`, s.summary)),
    "",
    "## Developers",
    link("Documentation", "/docs", "guides and quick start"),
    link("API reference", "/docs/api-reference", "every endpoint and field"),
    "",
    "## Company",
    link("About", "/about", "who we are"),
    link("Contact", "/contact", "sales and support"),
    link("FAQ", "/faq", "common questions"),
    "",
    "## FAQ",
    ...allFaqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
  ].join("\n");

  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
