"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site";
import { useBrand } from "@/components/shared/brand-context";

/**
 * Generic brand mark: a rounded tile with a brand's initials. Used for white-label resellers who
 * have not uploaded a logo (docs/26). SMSFLOW BD itself uses the logo images in public/brand.
 */
export function LogoMark({ className, initials = "SF" }: { className?: string; initials?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="color-mix(in oklab, var(--primary) 45%, var(--accent))" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <text
        x="15.5"
        y="20.5"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        fontSize="12.5"
        fontWeight="800"
        letterSpacing="-0.4"
        fill="var(--primary-foreground)"
      >
        {initials}
      </text>
      <circle cx="25.5" cy="25.5" r="2.4" fill="var(--accent)" />
    </svg>
  );
}

function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "SM";
}

/**
 * The SMSFLOW BD logo, or on a white-label domain (docs/26) the reseller's logo or name, read from
 * the BrandProvider of the layout.
 *
 * tone: "light" for light backgrounds, "dark" for dark ones (white wordmark), "auto" follows the
 * marketing header's on-dark variant (light-on-dark over a dark hero, see globals.css).
 */
export function Logo({
  className,
  withText = true,
  tone = "light",
}: {
  className?: string;
  withText?: boolean;
  tone?: "light" | "dark" | "auto";
}) {
  const brand = useBrand();

  if (brand?.isWhiteLabel) {
    return (
      <span className={cn("inline-flex items-center gap-2", className)} aria-label={withText ? undefined : brand.name}>
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- reseller logos are served by the API, any size
          <img src={brand.logoUrl} alt={withText ? "" : brand.name} className="h-8 w-auto max-w-40 object-contain" />
        ) : (
          <LogoMark initials={initialsOf(brand.name)} />
        )}
        {withText && !brand.logoUrl && <span className="text-[15px] font-semibold tracking-tight">{brand.name}</span>}
      </span>
    );
  }

  if (!withText) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small static asset, no optimisation needed
      <img src="/brand/smsflow-mark.png" alt={siteConfig.name} width={32} height={32} className={cn("size-8", className)} />
    );
  }

  const img = (src: string, extra?: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- small static asset, no optimisation needed
    <img src={src} alt={siteConfig.name} width={168} height={36} className={cn("h-9 w-auto", extra)} />
  );
  return (
    <span className={cn("inline-flex items-center", className)}>
      {tone === "dark" && img("/brand/smsflow-logo-on-dark.png")}
      {tone === "light" && img("/brand/smsflow-logo.png")}
      {tone === "auto" && (
        <>
          {img("/brand/smsflow-logo.png", "on-dark:hidden")}
          {img("/brand/smsflow-logo-on-dark.png", "hidden on-dark:block")}
        </>
      )}
    </span>
  );
}
