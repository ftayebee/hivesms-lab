import { optInDownload } from "@/lib/laravel/optin-download";

/** A white-label brand's logo (docs/26), served same-origin on the reseller's domain. Public. */
export const GET = optInDownload<{ id: string }>("whiteLabel", (p) => `public/brand/logo/${encodeURIComponent(p.id)}`);
