"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { requireAdminContext } from "@/features/admin/guard";
import type { PlatformPermission } from "@/lib/auth/permissions";
import { laravel, laravelActionError } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { tenantAction } from "@/lib/tenant-action";
import type { AdminWhiteLabel, WhiteLabel } from "./types";

/**
 * White-label resellers (docs/26-white-label.md). Laravel enforces every permission and rule
 * again; these actions only forward the caller's input with their session.
 */

const DISABLED: ActionResult<never> = { ok: false, error: "White labels are not enabled.", code: "FEATURE_DISABLED" };
const PAGE = "/dashboard/white-label";

async function call<T>(fn: () => Promise<{ data: T; meta: Record<string, unknown> }>, paths: string[]): Promise<ActionResult<T>> {
  try {
    const r = await fn();
    paths.forEach((p) => revalidatePath(p));
    return { ok: true, data: r.data, message: (r.meta.message as string | undefined) ?? undefined };
  } catch (err) {
    return laravelActionError(err);
  }
}

const BRAND_FIELDS = ["brandName", "primaryColor", "supportEmail", "supportPhone", "paymentInstructions"];

function brandForm(formData: FormData, extra: string[] = []): FormData {
  const form = new FormData();
  for (const k of [...BRAND_FIELDS, ...extra]) {
    const v = formData.get(k);
    if (typeof v === "string") form.set(k, v.trim());
  }
  const logo = formData.get("logo");
  if (logo instanceof File && logo.size > 0) form.set("logo", logo, logo.name);
  return form;
}

// ─── Reseller ───

export async function applyWhiteLabelAction(_prev: unknown, formData: FormData): Promise<ActionResult<WhiteLabel>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<WhiteLabel>("billing:manage", async () =>
    call(() => laravel.post<WhiteLabel>("app/white-label", brandForm(formData, ["domain", "domainOption", "note", "customerMaskingRate", "customerNonMaskingRate"]), { timeoutMs: 60_000 }), [PAGE]),
  );
}

export async function saveBrandingAction(_prev: unknown, formData: FormData): Promise<ActionResult<WhiteLabel>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<WhiteLabel>("billing:manage", async () => call(() => laravel.post<WhiteLabel>("app/white-label/branding", brandForm(formData), { timeoutMs: 60_000 }), [PAGE, "/dashboard"]));
}

export async function savePricingAction(_prev: unknown, formData: FormData): Promise<ActionResult<WhiteLabel>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  const body = { customerMaskingRate: String(formData.get("customerMaskingRate") ?? ""), customerNonMaskingRate: String(formData.get("customerNonMaskingRate") ?? "") };
  return tenantAction<WhiteLabel>("billing:manage", async () => call(() => laravel.put<WhiteLabel>("app/white-label/pricing", body), [PAGE]));
}

export async function cancelWhiteLabelAction(): Promise<ActionResult<WhiteLabel>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<WhiteLabel>("billing:manage", async () => call(() => laravel.post<WhiteLabel>("app/white-label/cancel"), [PAGE]));
}

export async function reactivateWhiteLabelAction(): Promise<ActionResult<WhiteLabel>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<WhiteLabel>("billing:manage", async () => call(() => laravel.post<WhiteLabel>("app/white-label/reactivate"), [PAGE]));
}

export async function adjustCustomerBalanceAction(customerId: string, direction: "CREDIT" | "DEBIT", amount: string, note: string): Promise<ActionResult<{ balance: string }>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<{ balance: string }>("billing:manage", async () =>
    call(() => laravel.post<{ balance: string }>(`app/white-label/customers/${encodeURIComponent(customerId)}/balance`, { direction, amount, note }), [PAGE]),
  );
}

/** Sets exactly which of the reseller's sender IDs one customer may use. */
export async function shareSenderIdsAction(customerId: string, senderIds: string[]): Promise<ActionResult<{ shared: string[]; removed: string[] }>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  return tenantAction<{ shared: string[]; removed: string[] }>("billing:manage", async () =>
    call(() => laravel.put<{ shared: string[]; removed: string[] }>(`app/white-label/customers/${encodeURIComponent(customerId)}/sender-ids`, { senderIds }), [PAGE]),
  );
}

// ─── Staff ───

async function staff<T>(permission: PlatformPermission, fn: () => Promise<{ data: T; meta: Record<string, unknown> }>, paths: string[]): Promise<ActionResult<T>> {
  if (!laravelEnabled("whiteLabel")) return DISABLED;
  try {
    await requireAdminContext(permission);
  } catch {
    return { ok: false, error: "You don't have permission to do that.", code: "FORBIDDEN" };
  }
  return call(fn, paths);
}

export async function reviewWhiteLabelAction(id: string, decision: "approve" | "reject" | "suspend" | "restore", note: string): Promise<ActionResult<AdminWhiteLabel>> {
  const permission: PlatformPermission = decision === "approve" ? "admin:white_labels:approve" : "admin:white_labels:review";
  const body = decision === "restore" ? undefined : { note };
  return staff(permission, () => laravel.post<AdminWhiteLabel>(`admin/white-labels/${encodeURIComponent(id)}/${decision}`, body), ["/admin/white-labels", `/admin/white-labels/${id}`]);
}

export async function saveWhiteLabelFeesAction(_prev: unknown, formData: FormData): Promise<ActionResult<unknown>> {
  const body = { setupFee: String(formData.get("setupFee") ?? ""), monthlyFee: String(formData.get("monthlyFee") ?? ""), domainFee: String(formData.get("domainFee") ?? "") };
  return staff("admin:settings:manage", () => laravel.put("admin/white-labels/fees", body), ["/admin/white-labels"]);
}
