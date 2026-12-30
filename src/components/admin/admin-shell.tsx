"use client";

import { useTransition } from "react";
import Link from "next/link";
import {
  Activity,
  LayoutGrid,
  BadgeCheck,
  Calculator,
  Building2,
  ChartColumn,
  CreditCard,
  Flag,
  Gauge,
  HeartPulse,
  Landmark,
  LifeBuoy,
  LogOut,
  Megaphone,
  MessageSquare,
  ScrollText,
  Settings,
  Shield,
  Tags,
  UserCog,
  Wallet,
  type LucideIcon,
  HandCoins,
  Banknote,
  ListChecks,
  CircleHelp,
  SlidersHorizontal,
  FileUp,
  Globe,
} from "lucide-react";
import { PanelFrame, sidebarFooterLink } from "@/components/shared/panel-chrome";
import { UserMenu, UserMenuTheme } from "@/components/shared/user-menu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { platformCan, type PlatformPermission, type PlatformRoleKey } from "@/lib/auth/permissions";
import { logoutAction } from "@/features/auth/actions";

type AdminLink = { href: string; label: string; icon: LucideIcon; perm: PlatformPermission; badgeKey?: string; feature?: string };

const NAV: { id: string; label?: string; icon?: LucideIcon; links: AdminLink[] }[] = [
  { id: "home", links: [{ href: "/admin", label: "Overview", icon: Gauge, perm: "admin:access" }] },
  {
    id: "customers",
    label: "Customers",
    icon: Building2,
    links: [
      { href: "/admin/customers", label: "Customers", icon: Building2, perm: "admin:customers:read" },
      { href: "/admin/usage", label: "Usage", icon: ChartColumn, perm: "admin:customers:read" },
      { href: "/admin/white-labels", label: "White labels", icon: Globe, perm: "admin:white_labels:review", feature: "whiteLabel" },
      { href: "/admin/support", label: "Support", icon: LifeBuoy, perm: "admin:support", badgeKey: "tickets" },
      { href: "/admin/abuse", label: "Abuse & leads", icon: Flag, perm: "admin:abuse:manage", badgeKey: "abuse" },
    ],
  },
  {
    id: "messaging",
    label: "Messaging",
    icon: MessageSquare,
    links: [
      { href: "/admin/campaigns", label: "Campaigns", icon: Megaphone, perm: "admin:campaigns:review", badgeKey: "campaigns" },
      { href: "/admin/messages", label: "Messages", icon: MessageSquare, perm: "admin:messages:read" },
      { href: "/admin/unconfirmed", label: "Unconfirmed SMS", icon: CircleHelp, perm: "admin:messages:read", badgeKey: "unconfirmed", feature: "adminApi" },
      { href: "/admin/sender-ids", label: "Sender IDs", icon: BadgeCheck, perm: "admin:sender_ids:review", badgeKey: "senders" },
      { href: "/admin/sender-catalog", label: "Sender catalog", icon: ListChecks, perm: "admin:sender_catalog:manage", feature: "senderCatalog" },
      { href: "/admin/processing", label: "Campaign processing", icon: SlidersHorizontal, perm: "admin:settings:manage", feature: "adminApi" },
      { href: "/admin/report-import", label: "Report import", icon: FileUp, perm: "admin:reports:import", feature: "reportImport" },
      { href: "/admin/api-logs", label: "API logs", icon: Activity, perm: "admin:messages:read" },
    ],
  },
  {
    id: "billing",
    label: "Billing & finance",
    icon: Wallet,
    links: [
      { href: "/admin/payments", label: "Payments", icon: CreditCard, perm: "admin:billing:read", badgeKey: "payments" },
      { href: "/admin/topups", label: "Manual payments", icon: HandCoins, perm: "admin:topups:review", badgeKey: "topups", feature: "manualTopups" },
      { href: "/admin/payment-methods", label: "Payment methods", icon: Banknote, perm: "admin:settings:manage", feature: "manualTopups" },
      { href: "/admin/wallets", label: "Wallets", icon: Wallet, perm: "admin:billing:read" },
      { href: "/admin/pricing", label: "Pricing", icon: Tags, perm: "admin:pricing:manage" },
      { href: "/admin/finance", label: "Finance", icon: Landmark, perm: "admin:finance:read" },
      { href: "/admin/costs", label: "Costs & margins", icon: Calculator, perm: "admin:finance:read" },
    ],
  },
  {
    id: "system",
    label: "Team & system",
    icon: Settings,
    links: [
      { href: "/admin/users", label: "Users & staff", icon: UserCog, perm: "admin:users:manage" },
      { href: "/admin/roles", label: "Roles", icon: Shield, perm: "admin:access" },
      { href: "/admin/settings", label: "Settings", icon: Settings, perm: "admin:settings:manage" },
      { href: "/admin/audit-logs", label: "Audit logs", icon: ScrollText, perm: "admin:audit:read" },
      { href: "/admin/system", label: "System health", icon: HeartPulse, perm: "admin:health:read" },
    ],
  },
];

export function AdminShell({ user, role, badges, features = [], children }: { user: { name: string; email: string }; role: PlatformRoleKey; badges: Record<string, number>; features?: readonly string[]; children: React.ReactNode }) {
  const [, start] = useTransition();
  const roleLabel = role.replace("_", " ").toLowerCase();
  const groups = NAV.map((g) => ({
    ...g,
    links: g.links
      .filter((n) => platformCan(role, n.perm) && (!n.feature || features.includes(n.feature)))
      .map((n) => ({ href: n.href, label: n.label, icon: n.icon, badge: n.badgeKey ? badges[n.badgeKey] : 0 })),
  }));
  return (
    <PanelFrame
      kind="admin"
      home="/admin"
      subtitle="Admin console"
      navLabel="Admin"
      groups={groups}
      storageKey="admin-nav"
      wide
      sidebarFooter={(rail, onNavigate) => (
        <Link href="/dashboard" onClick={onNavigate} className={sidebarFooterLink} title={rail ? "Customer dashboard" : undefined}>
          <LayoutGrid aria-hidden />
          <span className={cn("truncate transition-opacity", rail && "lg:opacity-0")}>Customer dashboard</span>
        </Link>
      )}
      userMenu={
        <UserMenu name={user.name} email={user.email} role={`Platform admin · ${roleLabel}`}>
          <DropdownMenuItem asChild>
            <Link href="/dashboard">
              <LayoutGrid /> Customer dashboard
            </Link>
          </DropdownMenuItem>
          <UserMenuTheme />
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => start(() => logoutAction())}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </UserMenu>
      }
    >
      {children}
    </PanelFrame>
  );
}
