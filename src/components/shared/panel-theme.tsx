"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { PANEL_THEME_KEY } from "@/components/shared/panel-theme-script";
import { cn } from "@/lib/utils";

/**
 * Light / dark / system theme for the admin panel and dashboard. The choice lives in localStorage;
 * the root layout's inline script applies it before first paint (panel-theme-script.ts) and this
 * keeps <html data-theme> in step after that.
 */
export type ThemeChoice = "system" | "light" | "dark";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(PANEL_THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function resolvePanelTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark" {
  return choice === "system" ? (prefersDark ? "dark" : "light") : choice;
}

function apply() {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = resolvePanelTheme(readChoice(), dark);
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function usePanelTheme() {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice);
  const resolved = useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light" as const,
  );
  const set = (next: ThemeChoice) => {
    try {
      localStorage.setItem(PANEL_THEME_KEY, next);
    } catch {
      /* storage unavailable: the theme still changes for this page */
    }
    apply();
  };
  return { choice, resolved, set };
}

/** Follows the OS theme while the choice is "system", and other tabs' changes. */
export function PanelThemeSync() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onStorage = (e: StorageEvent) => e.key === PANEL_THEME_KEY && apply();
    mq.addEventListener("change", apply);
    window.addEventListener("storage", onStorage);
    apply();
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}

/** One-click toggle between light and dark (the top bar). */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, set } = usePanelTheme();
  const dark = resolved === "dark";
  return (
    <button
      type="button"
      onClick={() => set(dark ? "light" : "dark")}
      className={className}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </button>
  );
}

/** System / light / dark segmented switch (the user menu). */
export function ThemeSwitch() {
  const { choice, set } = usePanelTheme();
  const options: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
    { value: "system", label: "System", Icon: Monitor },
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          aria-label={label}
          title={label}
          onClick={() => set(value)}
          className={cn(
            "grid size-7 place-items-center rounded-md transition-colors [&_svg]:size-3.5",
            choice === value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon aria-hidden />
        </button>
      ))}
    </div>
  );
}
