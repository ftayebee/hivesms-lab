"use client";

import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { PanelAvatar } from "@/components/shared/panel-chrome";
import { ThemeSwitch } from "@/components/shared/panel-theme";

/** The top bar's user menu: blue avatar, name and role, then the given items. */
export function UserMenu({ name, email, role, children }: { name: string; email: string; role: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-10 items-center gap-2.5 rounded-xl pl-1 pr-2 transition-colors hover:bg-muted" aria-label="Account menu">
        <PanelAvatar name={name} />
        <span className="hidden text-left leading-tight xl:block">
          <span className="block max-w-40 truncate text-[13px] font-semibold text-foreground">{name}</span>
          <span className="block max-w-40 truncate text-[11px] capitalize text-muted-foreground">{role}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60 rounded-2xl p-1.5">
        <div className="px-2.5 pb-2 pt-1.5">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        <DropdownMenuSeparator />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Theme" row with the system / light / dark switch. */
export function UserMenuTheme() {
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
      <span className="text-sm text-muted-foreground">Theme</span>
      <ThemeSwitch />
    </div>
  );
}
