/** White-label resellers (docs/26-white-label.md): shapes returned by the Laravel API. */

export type WhiteLabelStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED" | "CANCELLED";
export type DomainOption = "OWNED" | "PURCHASE";

export interface WhiteLabel {
  id: string;
  brandName: string;
  domain: string;
  primaryColor: string | null;
  logoUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  status: WhiteLabelStatus;
  domainOption: DomainOption;
  paymentInstructions: string | null;
  customerMaskingRate: string;
  customerNonMaskingRate: string;
  setupFee: string;
  domainFee: string;
  monthlyFee: string;
  paidUntil: string | null;
  suspendedBy: "BILLING" | "STAFF" | null;
  note: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWhiteLabel extends WhiteLabel {
  organization: { id: string; name: string } | null;
  reviewedBy: string | null;
  customerCount: number;
  dns?: DnsTargets;
}

export interface Quote {
  setupFee: string;
  domainFee: string;
  monthlyFee: string;
  dueOnApproval: string;
}

export interface DnsTargets {
  cname: string | null;
  ip: string | null;
}

export interface WhiteLabelOverview {
  eligible: boolean;
  whiteLabel: WhiteLabel | null;
  fees: { setupFee: string; monthlyFee: string; domainFee: string };
  quotes: Record<DomainOption, Quote>;
  wholesale: { maskingRate: string; nonMaskingRate: string } | null;
  dns: DnsTargets;
  reseller: { brandName: string; supportEmail: string | null; supportPhone: string | null; paymentInstructions: string | null } | null;
}

export interface ResellerCustomer {
  id: string;
  name: string;
  status: string;
  billingEmail: string | null;
  balance: string;
  createdAt: string;
  /** Ids of the reseller's own sender IDs this customer may use. */
  sharedSenderIds: string[];
}

/** One of the reseller's approved sender IDs, which they can share with customers. */
export interface ShareableSenderId {
  id: string;
  value: string;
  type: "MASKING" | "NON_MASKING";
}

export const WL_STATUS_LABEL: Record<WhiteLabelStatus, string> = {
  PENDING: "Under review",
  APPROVED: "Live",
  REJECTED: "Not approved",
  SUSPENDED: "Suspended",
  CANCELLED: "Cancelled",
};

export const WL_STATUS_TONE: Record<WhiteLabelStatus, "warning" | "success" | "danger" | "neutral"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  SUSPENDED: "danger",
  CANCELLED: "neutral",
};
