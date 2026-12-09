import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const alt = `${siteConfig.name}: SMS platform for Bangladesh`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage() {
  // The white-wordmark logo, made for dark backgrounds (public/brand).
  const logo = await readFile(join(process.cwd(), "public/brand/smsflow-logo-on-dark.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg, #020b26 0%, #041743 60%, #003a7a 100%)", color: "#E7ECF6", fontFamily: "sans-serif" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img only */}
        <img src={logoSrc} alt="" width={373} height={80} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.08, maxWidth: 950 }}>Bulk SMS, OTP and SMS API for Bangladesh</div>
          <div style={{ fontSize: 30, marginTop: 24, color: "#9FB0D4" }}>Delivery reports · BDT billing · Developer-friendly REST API</div>
        </div>
        <div style={{ display: "flex", height: 8, width: 240, background: "linear-gradient(90deg, #0050f8, #00d7fb)", borderRadius: 8 }} />
      </div>
    ),
    size,
  );
}
