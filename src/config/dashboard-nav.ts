import type { Messages } from "@/i18n";
import type { Permission } from "@/lib/auth/permissions";

export type NavIconName =
  | "LayoutDashboard"
  | "Megaphone"
  | "Send"
  | "FileSpreadsheet"
  | "BookUser"
  | "LayoutTemplate"
  | "BadgeCheck"
  | "BarChart3"
  | "Code2"
  | "Wallet"
  | "Receipt"
  | "Users"
  | "LifeBuoy"
  | "Settings"
  | "Globe"
  | "Building2";

export interface DashboardNavItem {
  key: keyof Messages["dashboardNav"];
  href: string;
  icon: NavIconName;
  permission?: Permission;
  /** Shown only when this opt-in module is enabled (LARAVEL_FEATURES, docs/23). */
  feature?: "dynamicSms" | "manualTopups" | "senderCatalog" | "whiteLabel";
}

export interface DashboardNavGroup {
  id: string;
  /** Without a section the links are listed flat at the top. */
  section?: keyof Messages["dashboardNav"];
  icon?: NavIconName;
  items: DashboardNavItem[];
}

export const dashboardNav: DashboardNavGroup[] = [
  {
    id: "home",
    items: [{ key: "overview", href: "/dashboard", icon: "LayoutDashboard", permission: "dashboard:read" }],
  },
  {
    id: "messaging",
    section: "messaging",
    icon: "Send",
    items: [
      { key: "send", href: "/dashboard/send", icon: "Send", permission: "sms:send" },
      { key: "campaigns", href: "/dashboard/campaigns", icon: "Megaphone", permission: "campaigns:read" },
      { key: "dynamicSms", href: "/dashboard/dynamic-sms", icon: "FileSpreadsheet", permission: "sms:send", feature: "dynamicSms" },
      { key: "reports", href: "/dashboard/reports", icon: "BarChart3", permission: "reports:read" },
    ],
  },
  {
    id: "audience",
    section: "audience",
    icon: "BookUser",
    items: [
      { key: "contacts", href: "/dashboard/contacts", icon: "BookUser", permission: "contacts:read" },
      { key: "templates", href: "/dashboard/templates", icon: "LayoutTemplate", permission: "templates:read" },
      { key: "senderIds", href: "/dashboard/sender-ids", icon: "BadgeCheck", permission: "sender_ids:read" },
    ],
  },
  {
    id: "billing",
    section: "billing",
    icon: "Wallet",
    items: [
      { key: "wallet", href: "/dashboard/wallet", icon: "Wallet", permission: "billing:read" },
      { key: "transactions", href: "/dashboard/transactions", icon: "Receipt", permission: "billing:read" },
      { key: "whiteLabel", href: "/dashboard/white-label", icon: "Globe", permission: "billing:read", feature: "whiteLabel" },
    ],
  },
  {
    id: "organization",
    section: "organization",
    icon: "Building2",
    items: [
      { key: "team", href: "/dashboard/team", icon: "Users", permission: "team:read" },
      { key: "api", href: "/dashboard/api", icon: "Code2", permission: "api_keys:read" },
      { key: "support", href: "/dashboard/support", icon: "LifeBuoy", permission: "support:read" },
      { key: "settings", href: "/dashboard/settings", icon: "Settings" },
    ],
  },
];
