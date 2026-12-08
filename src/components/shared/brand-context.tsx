"use client";

import { createContext, useContext } from "react";
import type { Brand } from "@/lib/brand";

/**
 * The brand of the current page (docs/26-white-label.md), resolved on the server from the request
 * host and handed to client components. Without a provider: the platform brand.
 */
const BrandContext = createContext<Brand | null>(null);

export function BrandProvider({ brand, children }: { brand: Brand; children: React.ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): Brand | null {
  return useContext(BrandContext);
}
