"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site";
import { useBrand } from "@/components/shared/brand-context";

/**
 * SMSFLOW BD brand mark: a rounded message tile carrying the "SF" monogram, with a small accent dot
 * for the message tail. On a white-label domain (docs/26) the reseller's logo or name is shown
 * instead, read from the BrandProvider of the layout.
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

export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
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

  return (
    <span className={cn("inline-flex items-center gap-2", className)} aria-label={withText ? undefined : siteConfig.name}>
      <LogoMark />
      {withText && (
        <span className="text-[15px] font-semibold tracking-tight">
          SMSFLOW
          <span className="ml-1 rounded bg-accent-soft px-1 py-px text-[11px] font-semibold text-accent">BD</span>
        </span>
      )}
    </span>
  );
}
