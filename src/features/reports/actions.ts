"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { laravel, laravelActionError } from "@/lib/laravel-api";
import { tenantAction } from "@/lib/tenant-action";

/** Turns the live report link of a campaign on (returns its token) or off. */
export async function liveReportLinkAction(campaignId: string, enabled: boolean): Promise<ActionResult<{ shareToken: string | null }>> {
  return tenantAction<{ shareToken: string | null }>("reports:export", async () => {
    try {
      const path = `app/campaigns/${encodeURIComponent(campaignId)}/share`;
      const res = enabled ? await laravel.post<{ shareToken: string }>(path) : await laravel.delete<{ shareToken: null }>(path);
      revalidatePath("/dashboard/reports", "layout");
      return { ok: true, data: { shareToken: res.data.shareToken }, message: enabled ? "Live report link is on." : "Live report link turned off. The old link no longer opens." };
    } catch (err) {
      return laravelActionError(err);
    }
  });
}
