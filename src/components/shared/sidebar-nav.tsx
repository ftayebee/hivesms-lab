"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SidebarLink {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Waiting items shown as a pill (admin queues). */
  badge?: number;
}

export interface SidebarGroup {
  /** Stable id, used to remember whether the group is open. */
  id: string;
  /** Without a label the links are listed flat, with no dropdown (e.g. the overview link). */
  label?: string;
  icon?: LucideIcon;
  links: SidebarLink[];
}

const ROOTS = new Set(["/dashboard", "/admin"]);

function isActive(pathname: string, href: string): boolean {
  return ROOTS.has(href) ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function Badge({ count }: { count: number }) {
  return (
    <span className="rounded-full bg-[#00d7fb] px-1.5 text-[10.5px] font-bold leading-[18px] text-[#020b26] tabular" aria-label={`${count} waiting`}>
      {count}
    </span>
  );
}

/** The navy sidebar's states (the same in both themes). */
const ACTIVE = "bg-white/15 text-white shadow-sm ring-1 ring-inset ring-white/20";
const IDLE = "text-[#f0f4fc]/80 hover:bg-white/10 hover:text-white";

/** The cyan mark at the sidebar's edge beside the current item. */
function ActiveBar({ nested }: { nested?: boolean }) {
  return nested ? (
    <span className="absolute -left-[13px] top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-[#00d7fb]" aria-hidden />
  ) : (
    <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[#00d7fb] shadow-[0_0_12px_rgb(0_215_251/0.7)]" aria-hidden />
  );
}

function NavLink({ link, active, nested, collapsed, onNavigate }: { link: SidebarLink; active: boolean; nested?: boolean; collapsed?: boolean; onNavigate?: () => void }) {
  const Icon = link.icon;
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={collapsed ? link.label : undefined}
      tabIndex={nested && collapsed ? -1 : undefined}
      className={cn(
        "relative flex items-center transition-colors",
        nested ? "h-9 gap-2 rounded-lg px-3 text-[13px]" : "h-10 gap-3 rounded-xl px-3 text-[13.5px] font-medium",
        active ? cn(ACTIVE, nested && "font-semibold") : IDLE,
      )}
    >
      {active && <ActiveBar nested={nested} />}
      {!nested && <Icon className="size-[18px] shrink-0" aria-hidden />}
      <span className={cn("flex-1 truncate transition-opacity", collapsed && !nested && "lg:opacity-0")}>{link.label}</span>
      {!!link.badge && <span className={cn(collapsed && !nested && "lg:hidden")}><Badge count={link.badge} /></span>}
    </Link>
  );
}

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
};

function readSaved(key: string): string {
  try {
    return localStorage.getItem(key) ?? "{}";
  } catch {
    return "{}";
  }
}

/**
 * Sidebar with collapsible groups. The group holding the current page is open (the user can still
 * close it while on that page); the others remember whether the user left them open, per sidebar.
 * collapsed: the desktop icon rail; opening a group from it asks the shell to expand (onExpand).
 */
export function GroupedSidebarNav({
  groups,
  storageKey,
  label,
  onNavigate,
  collapsed,
  onExpand,
}: {
  groups: SidebarGroup[];
  storageKey: string;
  label: string;
  onNavigate?: () => void;
  collapsed?: boolean;
  onExpand?: () => void;
}) {
  const pathname = usePathname();
  const visible = groups.filter((g) => g.links.length > 0);
  const activeGroup = visible.find((g) => g.links.some((l) => isActive(pathname, l.href)))?.id;
  const raw = useSyncExternalStore(subscribe, () => readSaved(storageKey), () => "{}");
  const saved = useMemo(() => {
    try {
      return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      return {};
    }
  }, [raw]);
  // Closing the current page's group lasts until the next page.
  const [closedHere, setClosedHere] = useState<{ path: string; id: string } | null>(null);

  const isOpen = (id: string) => (id === activeGroup ? !(closedHere?.path === pathname && closedHere.id === id) : !!saved[id]);

  const toggle = (id: string) => {
    if (collapsed) {
      onExpand?.();
      if (isOpen(id)) return;
    }
    if (id === activeGroup) {
      setClosedHere(isOpen(id) ? { path: pathname, id } : null);
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...saved, [id]: !saved[id] }));
    } catch {
      /* storage unavailable */
    }
    listeners.forEach((fn) => fn());
  };

  return (
    <nav aria-label={label} className="space-y-0.5">
      {visible.map((g) => {
        // A group with one link (or no label) needs no dropdown.
        if (!g.label || g.links.length === 1) {
          return (
            <ul key={g.id} className="space-y-0.5">
              {g.links.map((l) => (
                <li key={l.href}>
                  <NavLink link={l} active={isActive(pathname, l.href)} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          );
        }
        const expanded = isOpen(g.id) && !collapsed;
        const GroupIcon = g.icon ?? g.links[0].icon;
        const holdsPage = g.id === activeGroup;
        const showsActive = holdsPage && !expanded;
        const waiting = g.links.reduce((n, l) => n + (l.badge ?? 0), 0);
        const panelId = `nav-${storageKey}-${g.id}`;
        return (
          <div key={g.id}>
            <button
              type="button"
              onClick={() => toggle(g.id)}
              aria-expanded={expanded}
              aria-controls={panelId}
              title={collapsed ? g.label : undefined}
              className={cn(
                "relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium transition-colors",
                showsActive ? ACTIVE : holdsPage ? "text-white hover:bg-white/10" : IDLE,
              )}
            >
              {showsActive && <ActiveBar />}
              <GroupIcon className="size-[18px] shrink-0" aria-hidden />
              <span className={cn("flex-1 truncate text-left transition-opacity", collapsed && "lg:opacity-0")}>{g.label}</span>
              {!expanded && waiting > 0 && <span className={cn(collapsed && "lg:hidden")}><Badge count={waiting} /></span>}
              <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-300", expanded && "rotate-180", collapsed && "lg:opacity-0")} aria-hidden />
            </button>
            <div id={panelId} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
              <div className="overflow-hidden" inert={!expanded}>
                <ul className="relative ml-[21px] space-y-0.5 border-l border-white/15 py-1 pl-3">
                  {g.links.map((l) => (
                    <li key={l.href}>
                      <NavLink link={l} active={isActive(pathname, l.href)} nested onNavigate={onNavigate} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}

/** The trail for the top bar: [group, page] for the current path, plus "Details" below a list page. */
export function useNavTrail(groups: SidebarGroup[]): string[] {
  const pathname = usePathname();
  for (const g of groups) {
    const link = g.links.find((l) => isActive(pathname, l.href));
    if (!link) continue;
    const trail = [g.label && g.links.length > 1 && g.label !== link.label ? g.label : undefined, link.label].filter(Boolean) as string[];
    if (pathname !== link.href) trail.push(pathname.endsWith("/new") ? "New" : "Details");
    return trail;
  }
  return [];
}
