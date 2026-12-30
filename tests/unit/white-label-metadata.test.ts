import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/brand", () => ({ getBrand: vi.fn() }));

import { whiteLabelLayoutMetadata, whiteLabelPageMetadata } from "@/lib/seo-brand";

const brand = { name: "Acme SMS", logoUrl: "/brand-logo/abc" };

describe("white-label metadata (docs/26)", () => {
  it("page metadata names only the reseller and links nowhere else", () => {
    const m = whiteLabelPageMetadata(brand, "Log in", "Sign in to your SMSFLOW BD account.");
    const json = JSON.stringify(m);
    expect(json).not.toMatch(/smsflow/i);
    expect(m.description).toBe("Sign in to your Acme SMS account.");
    expect(m.alternates?.canonical).toBeNull();
    expect(m.openGraph).toMatchObject({ siteName: "Acme SMS", title: "Log in | Acme SMS" });
    expect(m.openGraph && "url" in m.openGraph).toBe(false);
    expect(m.robots).toMatchObject({ index: false });
  });

  it("layout metadata replaces the root layout's name and preview tags", () => {
    const m = whiteLabelLayoutMetadata(brand, "Dashboard");
    expect(JSON.stringify(m)).not.toMatch(/smsflow/i);
    expect(m.title).toEqual({ default: "Dashboard", template: "%s | Acme SMS" });
    expect(m.applicationName).toBe("Acme SMS");
    expect(m.icons).toEqual({ icon: "/brand-logo/abc" });
  });
});
