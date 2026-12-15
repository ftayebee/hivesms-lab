import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { siteConfig } from "@/config/site";
import { laravelData } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { logger } from "@/lib/logger";
import { isPlatformHost, normalizeHost } from "@/lib/brand-host";

/**
 * The brand a page is shown under (docs/26-white-label.md). On the platform's own hosts that is
 * SMSFLOW BD; on an approved reseller's domain it is the reseller's name, logo, colour and support
 * contacts. Looked up once per request and cached per host for a minute, so a brand change shows
 * up within a minute without a restart.
 */
export interface Brand {
  isWhiteLabel: boolean;
  name: string;
  domain: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  supportEmail: string;
  supportPhone: string;
  /** A reseller's domain with no live brand (suspended, cancelled or lookup failed): serve nothing, never our brand. */
  unavailable?: boolean;
}

export const parentBrand: Brand = {
  isWhiteLabel: false,
  name: siteConfig.name,
  domain: null,
  logoUrl: null,
  primaryColor: null,
  supportEmail: siteConfig.contact.supportEmail,
  supportPhone: siteConfig.contact.phone,
};

interface PublicBrand {
  id: string;
  brandName: string;
  domain: string;
  primaryColor: string | null;
  logoUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
}

const TTL_MS = 60_000;
/** A failed lookup is retried sooner than a confirmed answer. */
const ERROR_TTL_MS = 10_000;
const byHost = new Map<string, { brand: Brand; at: number; ttl: number }>();

function unavailableBrand(host: string): Brand {
  return { isWhiteLabel: true, unavailable: true, name: host, domain: host, logoUrl: null, primaryColor: null, supportEmail: "", supportPhone: "" };
}

export function whiteLabelEnabled(): boolean {
  return laravelEnabled("whiteLabel");
}

export async function requestHost(): Promise<string> {
  const h = await headers();
  return normalizeHost(h.get("x-forwarded-host") ?? h.get("host"));
}

async function lookup(host: string): Promise<Brand> {
  const hit = byHost.get(host);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.brand;
  // Not one of our hosts, so never fall back to our own brand: a suspended or unknown reseller domain shows nothing.
  let brand = unavailableBrand(host);
  let ttl = TTL_MS;
  try {
    const wl = await laravelData<PublicBrand | null>("public/brand", { host }, { auth: false, timeoutMs: 5_000 });
    if (wl) {
      brand = {
        isWhiteLabel: true,
        name: wl.brandName,
        domain: wl.domain,
        logoUrl: wl.logoUrl,
        primaryColor: wl.primaryColor,
        supportEmail: wl.supportEmail ?? "",
        supportPhone: wl.supportPhone ?? "",
      };
    }
  } catch (err) {
    unstable_rethrow(err);
    logger.warn({ err: (err as Error).message, host }, "brand lookup failed, showing the site as unavailable");
    ttl = ERROR_TTL_MS;
  }
  byHost.set(host, { brand, at: Date.now(), ttl });
  return brand;
}

export const getBrand = cache(async (): Promise<Brand> => {
  if (!whiteLabelEnabled()) return parentBrand;
  const host = await requestHost();
  if (isPlatformHost(host)) return parentBrand;
  return lookup(host);
});

/** CSS that recolours the primary tokens for a brand colour (globals.css defines the defaults). */
export function brandCss(brand: Brand): string | null {
  const c = brand.primaryColor;
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return null;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const fg = lum > 0.6 ? "#0b1220" : "#ffffff";
  const mix = (t: number) => `#${[r, g, b].map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, "0")).join("")}`;
  const dark = `#${[r, g, b].map((v) => Math.round(v * 0.85).toString(16).padStart(2, "0")).join("")}`;
  // The panels (globals.css, light or dark): the brand colour for links and focus, and for the
  // primary buttons in place of the platform blue. Matches the specificity of the theme rules.
  const panel = "html:has([data-panel]),html[data-theme]:has([data-panel])";
  return (
    `:root{--primary:${c};--primary-hover:${dark};--primary-foreground:${fg};--primary-soft:${mix(0.9)};--ring:${c};}` +
    `${panel}{--primary:${c};--primary-hover:${dark};--primary-foreground:${fg};--primary-soft:rgb(${r} ${g} ${b} / 0.12);--ring:${c};` +
    `--btn-from:${mix(0.12)};--btn-to:${c};--btn-hover-from:${mix(0.2)};--btn-hover-to:${mix(0.08)};--btn-fg:${fg};--btn-glow:rgb(${r} ${g} ${b} / 0.45);}`
  );
}
