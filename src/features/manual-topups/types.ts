/** Shapes of the Laravel payment-method and manual top-up API (docs/22, docs/26). */

export type ManualMethodType = "BKASH" | "NAGAD" | "ROCKET" | "BANK" | "OTHER";
export type GatewayMethodType = "STRIPE" | "SSLCOMMERZ" | "EPS" | "BKASH_PGW" | "NAGAD_PGW" | "AAMARPAY" | "SHURJOPAY";
export type PaymentMethodType = ManualMethodType | GatewayMethodType;

export interface PaymentMethod {
  id: string;
  type: PaymentMethodType;
  displayName: string;
  /** Null for online gateways (they have no receiving account). */
  accountNumber: string | null;
  accountName: string | null;
  accountType: string | null;
  bankName: string | null;
  branchName: string | null;
  routingNumber: string | null;
  instructions: string | null;
  minAmount: string | null;
  maxAmount: string | null;
  requireProof: boolean;
  requireSenderNumber: boolean;
  hasQr: boolean;
}

export interface AdminPaymentMethod extends PaymentMethod {
  kind: "manual" | "gateway";
  gatewayKey: string | null;
  /** Gateway settings that are not secret (null for manual methods). */
  config: Record<string, string | null> | null;
  /** Which secret fields have a stored value. The values themselves are never sent. */
  secretsSet: Record<string, boolean>;
  /** Gateway test mode (null for manual methods). */
  sandbox: boolean | null;
  active: boolean;
  sortOrder: number;
  qrName: string | null;
  updatedAt: string;
  createdAt: string;
}

export type TopUpStatus = "pending" | "under_review" | "approved" | "rejected" | "cancelled" | "refunded";

export interface TopUpRequest {
  id: string;
  reference: string | null;
  status: TopUpStatus;
  method: string | null;
  methodType: PaymentMethodType | null;
  paymentMethodId: string | null;
  amount: string;
  vatAmount: string;
  total: string;
  creditAmount: string;
  transactionId: string | null;
  senderNumber: string | null;
  paidAt: string | null;
  note: string | null;
  hasProof: boolean;
  proofName: string | null;
  rejectionReason: string | null;
  adminNote: string | null;
  submittedAt: string;
  completedAt: string | null;
}

export interface AdminTopUpRequest extends TopUpRequest {
  organization: { id: string; name: string } | null;
  flags: string[];
  internalNotes: Array<{ at: string; byId: string; note: string }>;
  review: { decision: string; byId: string; at: string; reason: string | null } | null;
  proofContentType: string | null;
  proofSize: number | null;
}

export const TOPUP_STATUS_LABEL: Record<TopUpStatus, string> = {
  pending: "Pending",
  under_review: "Under review",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/** Maps request statuses onto the shared StatusBadge vocabulary. */
export const TOPUP_BADGE: Record<TopUpStatus, string> = {
  pending: "PENDING",
  under_review: "IN_PROGRESS",
  approved: "APPROVED",
  rejected: "REJECTED",
  cancelled: "CANCELLED",
  refunded: "REFUNDED",
};

export const METHOD_LABEL: Record<PaymentMethodType, string> = {
  BKASH: "bKash (personal/merchant number)",
  NAGAD: "Nagad (personal/merchant number)",
  ROCKET: "Rocket",
  BANK: "Bank transfer",
  OTHER: "Other",
  STRIPE: "Stripe",
  SSLCOMMERZ: "SSLCommerz",
  EPS: "EPS",
  BKASH_PGW: "bKash payment gateway",
  NAGAD_PGW: "Nagad payment gateway",
  AAMARPAY: "aamarPay",
  SHURJOPAY: "ShurjoPay",
};

/** One field a payment method type needs (GatewayCatalog.php). */
export interface CatalogField {
  name: string;
  label: string;
  input: "text" | "secret" | "textarea" | "secretTextarea" | "select";
  required: boolean;
  secret: boolean;
  max: number;
  pattern: string | null;
  patternMessage: string | null;
  hint: string | null;
  placeholder: string | null;
  options: string[];
}

export interface CatalogEntry {
  type: PaymentMethodType;
  label: string;
  group: "manual" | "gateway";
  description: string;
  docsUrl: string | null;
  /** Whether the gateway has a separate sandbox (Stripe follows its key prefix instead). */
  sandbox: boolean;
  /** Setup notes with this site's webhook URL and server IP filled in. */
  setup: string | null;
  gatewayKey: string | null;
  fields: CatalogField[];
}
