import { brandCss, type Brand } from "@/lib/brand";

/** Recolours the primary tokens for a white-label brand colour. Renders nothing for the platform brand. */
export function BrandStyle({ brand }: { brand: Brand }) {
  const css = brandCss(brand);
  return css ? <style>{css}</style> : null;
}
