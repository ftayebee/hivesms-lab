import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ host: "", answer: null as unknown, fail: false }));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: state.host }) }));
vi.mock("@/lib/laravel/flags", () => ({ laravelEnabled: () => true }));
vi.mock("@/lib/laravel-api", () => ({
  laravelData: async () => {
    if (state.fail) throw new Error("backend down");
    return state.answer;
  },
}));

import { getBrand } from "@/lib/brand";

describe("brand on a reseller domain (docs/26)", () => {
  beforeEach(() => {
    process.env.APP_URL = "https://smsflow.bd";
    state.answer = null;
    state.fail = false;
  });

  it("serves the reseller's brand while it is live", async () => {
    state.host = "live.example.org";
    state.answer = { id: "1", brandName: "Acme SMS", domain: "live.example.org", primaryColor: null, logoUrl: null, supportEmail: null, supportPhone: null };
    const b = await getBrand();
    expect(b).toMatchObject({ isWhiteLabel: true, name: "Acme SMS" });
    expect(b.unavailable).toBeFalsy();
  });

  it("never falls back to our brand on a suspended or unknown domain", async () => {
    state.host = "suspended.example.org";
    const b = await getBrand();
    expect(b).toMatchObject({ isWhiteLabel: true, unavailable: true, domain: "suspended.example.org" });
    expect(b.name).not.toMatch(/smsflow/i);
  });

  it("shows the site as unavailable when the lookup fails", async () => {
    state.host = "flaky.example.org";
    state.fail = true;
    expect(await getBrand()).toMatchObject({ unavailable: true });
  });

  it("keeps our own brand on our own host", async () => {
    state.host = "smsflow.bd";
    expect(await getBrand()).toMatchObject({ isWhiteLabel: false });
  });
});
