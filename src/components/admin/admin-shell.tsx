"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Dialog as D } from "radix-ui";
import {
  Activity,
  ArrowLeft,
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
  Menu,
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
import { Logo } from "@/components/shared/logo";
import { GroupedSidebarNav } from "@/components/shared/sidebar-nav";
import { SheetContent } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { platformCan, type PlatformPermission, type PlatformRoleKey } from "@/lib/auth/permissions";
import { logoutAction } from "@/features/auth/actions";
import { useCloseOnNavigate } from "@/hooks/use-close-on-navigate";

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
  const [open, setOpen] = useCloseOnNavigate();
  const [, start] = useTransition();
  const nav = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2 px-5">
        <Logo />
        <Badge tone="warning">Admin</Badge>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <GroupedSidebarNav
          groups={NAV.map((g) => ({
            ...g,
            links: g.links
              .filter((n) => platformCan(role, n.perm) && (!n.feature || features.includes(n.feature)))
              .map((n) => ({ href: n.href, label: n.label, icon: n.icon, badge: n.badgeKey ? badges[n.badgeKey] : 0 })),
          }))}
          storageKey="admin-nav"
          label="Admin"
        />
      </div>
      <div className="border-t border-border p-3">
        <Link href="/dashboard" className="flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Customer dashboard
        </Link>
      </div>
    </div>
  );
  return (
    <div className="min-h-dvh bg-surface">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-border bg-background lg:block">{nav}</aside>
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur md:px-6">
          <D.Root open={open} onOpenChange={setOpen}>
            <D.Trigger className="grid size-9 place-items-center rounded-md hover:bg-muted lg:hidden" aria-label="Open menu">
              <Menu className="size-5" aria-hidden />
            </D.Trigger>
            <SheetContent title="Admin navigation" className="w-72">
              {nav}
            </SheetContent>
          </D.Root>
          <p className="hidden text-sm text-muted-foreground sm:block">
            Signed in as <span className="font-medium text-foreground">{user.name}</span> · {role.replace("_", " ").toLowerCase()}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => start(() => logoutAction())} className="flex h-9 items-center gap-2 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1400px] p-4 md:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
