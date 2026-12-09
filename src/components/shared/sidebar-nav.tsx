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
    <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning tabular" aria-label={`${count} waiting`}>
      {count}
    </span>
  );
}

function NavLink({ link, active, nested, onNavigate }: { link: SidebarLink; active: boolean; nested?: boolean; onNavigate?: () => void }) {
  const Icon = link.icon;
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
        nested ? "h-8 text-[13px]" : "h-9",
        active ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className={cn("shrink-0", nested ? "size-3.5" : "size-4")} aria-hidden />
      <span className="flex-1 truncate">{link.label}</span>
      {!!link.badge && <Badge count={link.badge} />}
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
 */
export function GroupedSidebarNav({ groups, storageKey, label, onNavigate }: { groups: SidebarGroup[]; storageKey: string; label: string; onNavigate?: () => void }) {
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
    <nav aria-label={label} className="space-y-1">
      {visible.map((g) => {
        // A group with one link (or no label) needs no dropdown.
        if (!g.label || g.links.length === 1) {
          return (
            <ul key={g.id} className="space-y-0.5">
              {g.links.map((l) => (
                <li key={l.href}>
                  <NavLink link={l} active={isActive(pathname, l.href)} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          );
        }
        const expanded = isOpen(g.id);
        const GroupIcon = g.icon;
        const waiting = g.links.reduce((n, l) => n + (l.badge ?? 0), 0);
        const panelId = `nav-${storageKey}-${g.id}`;
        return (
          <div key={g.id}>
            <button
              type="button"
              onClick={() => toggle(g.id)}
              aria-expanded={expanded}
              aria-controls={panelId}
              className={cn(
                "flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors hover:bg-muted",
                g.id === activeGroup ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {GroupIcon && <GroupIcon className="size-4 shrink-0" aria-hidden />}
              <span className="flex-1 truncate text-left">{g.label}</span>
              {!expanded && waiting > 0 && <Badge count={waiting} />}
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", expanded && "rotate-180")} aria-hidden />
            </button>
            <div id={panelId} className={cn("grid transition-[grid-template-rows] duration-200 ease-out", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
              <ul className="ml-[1.3rem] space-y-0.5 overflow-hidden border-l border-border pl-2" inert={!expanded}>
                {g.links.map((l, i) => (
                  <li key={l.href} className={cn(i === 0 && "pt-0.5", i === g.links.length - 1 && "pb-1")}>
                    <NavLink link={l} active={isActive(pathname, l.href)} nested onNavigate={onNavigate} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
