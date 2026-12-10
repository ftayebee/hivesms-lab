import "server-only";
import { laravel, laravelData } from "@/lib/laravel-api";
import type { AdminWhiteLabel, DnsTargets, ResellerCustomer, ShareableSenderId, WhiteLabelOverview, WhiteLabelStatus } from "./types";

/** Reads for the white-label pages (Laravel only, opt-in `whiteLabel`). */

export async function whiteLabelOverview() {
  return laravelData<WhiteLabelOverview>("app/white-label");
}

export async function resellerCustomers(page = 1, q?: string) {
  const res = await laravel.get<ResellerCustomer[]>("app/white-label/customers", { page, q });
  return { rows: res.data, total: Number(res.meta.total ?? res.data.length), pageSize: Number(res.meta.pageSize ?? 20) };
}

/** The reseller's approved sender IDs they can give their customers. */
export async function shareableSenderIds() {
  return laravelData<ShareableSenderId[]>("app/white-label/sender-ids");
}

export async function adminWhiteLabels(q: { status?: WhiteLabelStatus; q?: string; page: number }) {
  const res = await laravel.get<AdminWhiteLabel[]>("admin/white-labels", q);
  return { rows: res.data, total: Number(res.meta.total ?? 0), pageSize: Number(res.meta.pageSize ?? 20) };
}

export async function adminWhiteLabel(id: string) {
  return laravelData<AdminWhiteLabel>(`admin/white-labels/${encodeURIComponent(id)}`);
}

export async function adminWhiteLabelFees() {
  return laravelData<{ setupFee: string; monthlyFee: string; domainFee: string; dns: DnsTargets }>("admin/white-labels/fees");
}
