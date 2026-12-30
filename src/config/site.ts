/**
 * Brand and business configuration.
 *
 * Everything that identifies the operating company lives here so the product can be rebranded
 * without touching components. Admin → Settings → Website content can override the contact details.
 */
export const siteConfig = {
  name: "SMSFLOW BD",
  shortName: "SMSFLOW BD",
  legalName: "SMSFLOW BD",
  tagline: "SMS infrastructure for businesses in Bangladesh",
  description:
    "Send bulk, transactional and promotional SMS in Bangladesh through a campaign dashboard or a REST API, with delivery reports, BDT billing and team controls.",
  url: process.env.APP_URL ?? "http://localhost:3000",
  locale: "en_BD",
  currency: "BDT",
  timezone: "Asia/Dhaka",
  country: "BD",
  // Public contact details. Admin → Settings → Website content can override them at runtime.
  contact: {
    email: "support@smsflow.bd",
    supportEmail: "support@smsflow.bd",
    salesEmail: "support@smsflow.bd",
    abuseEmail: "support@smsflow.bd",
    phone: "" as string,
    address: "Dhaka, Bangladesh",
    hours: "Sunday to Thursday, 10:00 to 18:00 (Asia/Dhaka)",
  },
  social: {
    facebook: "",
    linkedin: "",
    github: "",
  },
  apiBaseUrl: `${process.env.APP_URL ?? "http://localhost:3000"}/api/v1`,
} as const;

export type SiteConfig = typeof siteConfig;
