"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BookUser,
  Building2,
  Check,
  ChevronsUpDown,
  Code2,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  LifeBuoy,
  LogOut,
  Megaphone,
  Receipt,
  Send,
  FileSpreadsheet,
  Globe,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { type SidebarGroup } from "@/components/shared/sidebar-nav";
import { supportChatLogout } from "@/components/shared/support-chat";
import { PanelFrame, panelIconButton, sidebarFooterLink } from "@/components/shared/panel-chrome";
import { UserMenu, UserMenuTheme } from "@/components/shared/user-menu";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { dashboardNav, type NavIconName } from "@/config/dashboard-nav";
import { useI18n } from "@/i18n/client";
import { useBrand } from "@/components/shared/brand-context";
import { LOCALE_LABELS, LOCALES } from "@/i18n";
import { logoutAction, setLocaleAction, switchOrganizationAction } from "@/features/auth/actions";

const ICONS: Record<NavIconName, LucideIcon> = {
  LayoutDashboard,
  Megaphone,
  Send,
  FileSpreadsheet,
  BookUser,
  LayoutTemplate,
  BadgeCheck,
  BarChart3,
  Code2,
  Wallet,
  Receipt,
  Users,
  LifeBuoy,
  Settings,
  Globe,
  Building2,
};

export interface ShellProps {
  user: { name: string; email: string; isStaff: boolean };
  organization: { id: string; name: string; roleName: string };
  organizations: { id: string; name: string }[];
  permissions: readonly string[];
  /** Enabled opt-in modules (LARAVEL_FEATURES); nav items with a `feature` need theirs. */
  features?: readonly string[];
  unreadNotifications: number;
  balanceLabel: string | null;
  children: React.ReactNode;
}

function useNavGroups(permissions: readonly string[], features: readonly string[] = []): SidebarGroup[] {
  const { t } = useI18n();
  return dashboardNav.map((g) => ({
    id: g.id,
    label: g.section ? t.dashboardNav[g.section] : undefined,
    icon: g.icon ? ICONS[g.icon] : undefined,
    links: g.items
      .filter((i) => (!i.permission || permissions.includes(i.permission)) && (!i.feature || features.includes(i.feature)))
      .map((i) => ({ href: i.href, label: t.dashboardNav[i.key], icon: ICONS[i.icon] })),
  }));
}

function OrgSwitcher({ organization, organizations }: Pick<ShellProps, "organization" | "organizations">) {
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left text-white transition-colors hover:bg-white/10 disabled:opacity-60"
        disabled={pending}
        aria-label={`Organization: ${organization.name}. Switch organization`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[image:var(--brand-gradient)] text-[12px] font-bold text-white" aria-hidden>
          {organization.name.trim().charAt(0).toUpperCase() || <Building2 className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-tight">{organization.name}</span>
          <span className="block truncate text-[11px] leading-tight text-[#c0cfee]">{organization.roleName}</span>
        </span>
        <ChevronsUpDown className="size-4 text-[#c0cfee]" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        {organizations.map((o) => (
          <DropdownMenuItem key={o.id} onSelect={() => o.id !== organization.id && start(() => switchOrganizationAction(o.id))}>
            <Building2 />
            <span className="flex-1 truncate">{o.name}</span>
            {o.id === organization.id && <Check className="!text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DashboardShell({ user, organization, organizations, permissions, features, unreadNotifications, balanceLabel, children }: ShellProps) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const brand = useBrand();
  const [, start] = useTransition();
  const groups = useNavGroups(permissions, features);

  const tools = (
    <>
      {balanceLabel && (
        <Link
          href="/dashboard/wallet"
          className="mr-1 hidden h-10 items-center gap-2 rounded-xl border border-input bg-card px-3 text-[13px] font-semibold tabular shadow-xs transition hover:border-faint/60 md:inline-flex"
          title={t.dashboardNav.wallet}
        >
          <Wallet className="size-4 text-primary" aria-hidden />
          {balanceLabel}
        </Link>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger className={panelIconButton} aria-label={t.common.language} title={t.common.language}>
          <Languages aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {LOCALES.map((l) => (
            <DropdownMenuItem key={l} onSelect={() => start(async () => { await setLocaleAction(l); router.refresh(); })}>
              <span className="flex-1">{LOCALE_LABELS[l]}</span>
              {locale === l && <Check className="!text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Link
        href="/dashboard/notifications"
        className={panelIconButton}
        aria-label={unreadNotifications ? `${t.dashboardNav.notifications} (${unreadNotifications} unread)` : t.dashboardNav.notifications}
        title={t.dashboardNav.notifications}
      >
        <Bell aria-hidden />
        {unreadNotifications > 0 && (
          <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white tabular">
            {unreadNotifications > 9 ? "9+" : unreadNotifications}
          </span>
        )}
      </Link>
    </>
  );

  return (
    <PanelFrame
      kind="dashboard"
      home="/dashboard"
      subtitle={brand?.isWhiteLabel ? organization.name : "Bulk SMS console"}
      navLabel="Dashboard"
      groups={groups}
      storageKey="dashboard-nav"
      skipLabel={t.nav.skipToContent}
      openMenuLabel={t.nav.openMenu}
      sidebarTop={() => <OrgSwitcher organization={organization} organizations={organizations} />}
      sidebarFooter={(rail, onNavigate) =>
        user.isStaff && (
          <Link href="/admin" onClick={onNavigate} className={sidebarFooterLink} title={rail ? t.dashboardNav.admin : undefined}>
            <ShieldCheck aria-hidden />
            <span className={cn("truncate transition-opacity", rail && "lg:opacity-0")}>{t.dashboardNav.admin}</span>
          </Link>
        )
      }
      tools={tools}
      userMenu={
        <UserMenu name={user.name} email={user.email} role={organization.roleName}>
          <DropdownMenuItem asChild>
            <Link href="/dashboard/settings">
              <User /> Profile and security
            </Link>
          </DropdownMenuItem>
          {/* A reseller's domain does not serve our docs (docs/26). */}
          {!brand?.isWhiteLabel && (
            <DropdownMenuItem asChild>
              <Link href="/docs" target="_blank">
                <Code2 /> API documentation
              </Link>
            </DropdownMenuItem>
          )}
          {user.isStaff && (
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <ShieldCheck /> {t.dashboardNav.admin}
              </Link>
            </DropdownMenuItem>
          )}
          <UserMenuTheme />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={() => {
              supportChatLogout();
              start(() => logoutAction());
            }}
          >
            <LogOut /> {t.common.signOut}
          </DropdownMenuItem>
        </UserMenu>
      }
    >
      {children}
    </PanelFrame>
  );
}
