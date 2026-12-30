"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { ChevronsLeft, CornerDownLeft, Menu, Search, X } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { GroupedSidebarNav, useNavTrail, type SidebarGroup } from "@/components/shared/sidebar-nav";
import { PanelThemeSync, ThemeToggle } from "@/components/shared/panel-theme";
import { useCloseOnNavigate } from "@/hooks/use-close-on-navigate";
import { cn, initials } from "@/lib/utils";

/**
 * The console frame shared by the admin panel and the customer dashboard: a navy sidebar with
 * collapsible groups (an icon rail on desktop when collapsed), a top bar with the page trail,
 * page search (Ctrl K), tools, the theme toggle and the user menu, then the page.
 * [data-panel] switches the panels' look on (globals.css).
 */

/** A quiet icon button for the top bar. */
export const panelIconButton =
  "relative grid size-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-[19px]";

/** Sidebar footer link (Customer dashboard, Admin console). */
export const sidebarFooterLink =
  "flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] text-[#f0f4fc]/75 transition hover:bg-white/10 hover:text-white [&_svg]:size-[18px] [&_svg]:shrink-0";

const RAIL_KEY = "smsflow-sidebar";
const railListeners = new Set<() => void>();
function readRail(): boolean {
  try {
    return localStorage.getItem(RAIL_KEY) === "rail";
  } catch {
    return false;
  }
}
function setRail(rail: boolean) {
  try {
    localStorage.setItem(RAIL_KEY, rail ? "rail" : "full");
  } catch {
    /* storage unavailable */
  }
  railListeners.forEach((fn) => fn());
}
const subscribeRail = (fn: () => void) => {
  railListeners.add(fn);
  return () => {
    railListeners.delete(fn);
  };
};

/** The blue-to-cyan avatar tile of the top bar's user menu. */
export function PanelAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-[image:var(--brand-gradient)] text-xs font-bold text-white", className)}>
      {initials(name)}
    </span>
  );
}

export function PanelFrame({
  kind,
  home,
  subtitle,
  navLabel,
  groups,
  storageKey,
  sidebarTop,
  sidebarFooter,
  tools,
  userMenu,
  skipLabel = "Skip to content",
  openMenuLabel = "Open menu",
  wide,
  children,
}: {
  kind: "admin" | "dashboard";
  home: string;
  /** Under the logo: "Admin console", the workspace name. */
  subtitle: string;
  navLabel: string;
  groups: SidebarGroup[];
  storageKey: string;
  /** Above the navigation (the workspace switcher); hidden on the rail. */
  sidebarTop?: (collapsed: boolean) => React.ReactNode;
  /** Above "Collapse sidebar". */
  sidebarFooter?: (collapsed: boolean, onNavigate?: () => void) => React.ReactNode;
  /** Top bar controls before the theme toggle. */
  tools?: React.ReactNode;
  /** The user menu (avatar trigger and its dropdown). */
  userMenu: React.ReactNode;
  skipLabel?: string;
  openMenuLabel?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useCloseOnNavigate();
  const collapsed = useSyncExternalStore(subscribeRail, readRail, () => false);
  const [search, setSearch] = useState(false);
  const trail = useNavTrail(groups);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sidebar = (rail: boolean, onNavigate?: () => void) => (
    <div className="panel-sidebar relative flex h-full flex-col overflow-hidden text-[#f0f4fc]">
      <div className="pointer-events-none absolute -left-20 -top-24 size-72 rounded-full bg-[#0a5cff]/25 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -right-16 bottom-10 size-56 rounded-full bg-[#00d7fb]/10 blur-3xl" aria-hidden />
      <div className="panel-grain pointer-events-none absolute inset-0" aria-hidden />

      <Link href={home} onClick={onNavigate} className="relative flex h-16 shrink-0 items-center gap-3 overflow-hidden px-5" aria-label="Home">
        <span className={cn("min-w-0 transition-opacity duration-200", rail && "lg:hidden")}>
          <Logo tone="dark" className="[&_img]:h-8 [&>span]:text-white" />
          <span className="mt-0.5 block truncate text-[11px] font-medium text-[#c0cfee]">{subtitle}</span>
        </span>
        {rail && <Logo withText={false} className="hidden lg:block" />}
      </Link>

      {sidebarTop && !rail && <div className="relative px-3 pb-3">{sidebarTop(rail)}</div>}

      <div className="relative flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-1">
        <GroupedSidebarNav groups={groups} storageKey={storageKey} label={navLabel} onNavigate={onNavigate} collapsed={rail} onExpand={() => setRail(false)} />
      </div>

      <div className="relative shrink-0 space-y-0.5 border-t border-white/10 p-3">
        {sidebarFooter?.(rail, onNavigate)}
        {!onNavigate && (
          <button type="button" onClick={() => setRail(!rail)} className={cn(sidebarFooterLink, "hidden w-full lg:flex")} aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}>
            <ChevronsLeft className={cn("transition-transform duration-500", rail && "rotate-180")} aria-hidden />
            <span className={cn("truncate transition-opacity", rail && "opacity-0")}>Collapse sidebar</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div data-panel={kind} data-rail={collapsed || undefined} className="flex min-h-dvh bg-background">
      <PanelThemeSync />
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        {skipLabel}
      </a>
      <aside
        className={cn(
          "sticky top-0 z-40 hidden h-dvh shrink-0 border-r border-white/10 transition-[width] duration-300 ease-out lg:block",
          collapsed ? "w-[76px]" : "w-[272px]",
        )}
      >
        {sidebar(collapsed)}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl sm:px-6">
          <D.Root open={open} onOpenChange={setOpen}>
            <D.Trigger className="-ml-1 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted lg:hidden" aria-label={openMenuLabel}>
              <Menu className="size-5" aria-hidden />
            </D.Trigger>
            <D.Portal>
              <D.Overlay className="fixed inset-0 z-[60] bg-[var(--backdrop)] backdrop-blur-sm data-[state=open]:animate-fade-in lg:hidden" />
              <D.Content className="fixed inset-y-0 left-0 z-[70] w-[272px] max-w-[85vw] shadow-lg data-[state=open]:animate-fade-in lg:hidden">
                <D.Title className="sr-only">{navLabel}</D.Title>
                {sidebar(false, () => setOpen(false))}
                <D.Close className="absolute right-3 top-4 rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
                  <X className="size-4" aria-hidden />
                </D.Close>
              </D.Content>
            </D.Portal>
          </D.Root>

          <nav className="hidden min-w-0 max-w-[20rem] shrink items-center gap-2 text-sm lg:flex" aria-label="Breadcrumb">
            {trail.map((c, i) => (
              <span key={`${i}-${c}`} className="flex min-w-0 items-center gap-2">
                {i > 0 && <span className="shrink-0 text-input">/</span>}
                <span className={cn("min-w-0 truncate", i === trail.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground")}>{c}</span>
              </span>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setSearch(true)}
            className="group flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-input bg-card px-3 text-sm text-faint shadow-xs transition hover:border-faint/60 sm:max-w-md lg:ml-4"
            aria-label="Search pages"
          >
            <Search className="size-4 shrink-0 transition-colors group-hover:text-primary" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left">Search pages…</span>
            <kbd className="hidden shrink-0 rounded-md border border-input bg-muted px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground xl:inline">Ctrl K</kbd>
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {tools}
            <ThemeToggle className={panelIconButton} />
            {userMenu}
          </div>
        </header>

        <main id="main" className={cn("mx-auto w-full flex-1 px-4 py-6 sm:px-6 lg:px-8", wide ? "max-w-[1600px]" : "max-w-[1280px]")}>
          {children}
        </main>
      </div>

      <CommandPalette open={search} onOpenChange={setSearch} groups={groups} />
    </div>
  );
}

/** Ctrl K: jump to any page of the sidebar. */
function CommandPalette({ open, onOpenChange, groups }: { open: boolean; onOpenChange: (v: boolean) => void; groups: SidebarGroup[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const items = useMemo(
    () => groups.flatMap((g) => g.links.map((l) => ({ ...l, group: g.label && g.links.length > 1 ? g.label : "Pages" }))),
    [groups],
  );
  const q = query.trim().toLowerCase();
  const results = q ? items.filter((i) => `${i.label} ${i.group}`.toLowerCase().includes(q)) : items;
  const current = Math.min(index, Math.max(results.length - 1, 0));

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  return (
    <D.Root
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) setQuery("");
      }}
    >
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-[var(--backdrop)] backdrop-blur-[3px] data-[state=open]:animate-fade-in" />
        <D.Content
          className="fixed left-1/2 top-[12vh] z-[70] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-lift)] data-[state=open]:animate-slide-in"
          aria-describedby={undefined}
        >
          <D.Title className="sr-only">Search pages</D.Title>
          <div className="flex items-center gap-2.5 border-b border-border px-4">
            <Search className="size-4 shrink-0 text-faint" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setIndex(Math.min(current + 1, results.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setIndex(Math.max(current - 1, 0));
                } else if (e.key === "Enter" && results[current]) {
                  e.preventDefault();
                  go(results[current].href);
                }
              }}
              placeholder="Search pages…"
              aria-label="Search pages"
              role="combobox"
              aria-expanded
              aria-controls="panel-search-results"
              aria-activedescendant={results[current] ? `panel-search-${current}` : undefined}
              className="h-14 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-faint"
            />
            <kbd className="rounded-md border border-input bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">Esc</kbd>
          </div>
          <ul ref={listRef} id="panel-search-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {results.map((r, i) => {
              const Icon = r.icon;
              return (
                <li key={r.href} id={`panel-search-${i}`} role="option" aria-selected={i === current}>
                  <button
                    type="button"
                    onClick={() => go(r.href)}
                    onMouseMove={() => setIndex(i)}
                    className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm", i === current ? "bg-muted text-foreground" : "text-muted-foreground")}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    <span className="flex-1 truncate font-medium text-foreground">{r.label}</span>
                    <span className="text-xs text-faint">{r.group}</span>
                    {i === current && <CornerDownLeft className="size-3.5 text-faint" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {!results.length && <li className="px-3 py-8 text-center text-sm text-muted-foreground">No page matches “{query}”.</li>}
          </ul>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
