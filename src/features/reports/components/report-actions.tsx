"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ExternalLink, Eye, Link2Off, Radio, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CopyButton } from "@/components/shared/copy-button";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";
import { liveReportLinkAction } from "../actions";

// Distinct colours: View = brand blue, Share live = green.
export const VIEW_STYLE = "border-primary/30 bg-primary-soft text-primary hover:bg-primary-soft/70";
export const SHARE_STYLE = "border-success/40 bg-success-soft text-success hover:bg-success-soft/70";

/** View + Share live buttons for one campaign row (the API group has View only). */
export function ReportRowActions({ viewHref, campaignId, shareToken, canShare, size = "sm" }: { viewHref: string; campaignId: string | null; shareToken: string | null; canShare: boolean; size?: "sm" | "md" }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Button asChild size={size} variant="outline" className={VIEW_STYLE}>
        <Link href={viewHref}>
          <Eye /> View
        </Link>
      </Button>
      {campaignId && canShare && <ShareLiveReport campaignId={campaignId} shareToken={shareToken} size={size} />}
    </div>
  );
}

export function ShareLiveReport({ campaignId, shareToken, size = "sm" }: { campaignId: string; shareToken: string | null; size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState(shareToken);
  const [pending, start] = useTransition();
  // The dialog only renders in the browser, so the current origin (a reseller's own domain too) is known.
  const url = token && typeof window !== "undefined" ? `${window.location.origin}/live/${token}` : "";

  function toggle(enabled: boolean) {
    start(async () => {
      const r = await liveReportLinkAction(campaignId, enabled);
      if (r.ok) {
        setToken(r.data?.shareToken ?? null);
        if (!enabled) toast.success(r.message ?? "Link turned off.");
      } else toast.error(r.error);
    });
  }

  return (
    <>
      <Button
        size={size}
        variant="outline"
        className={SHARE_STYLE}
        onClick={() => {
          setOpen(true);
          if (!token) toggle(true);
        }}
      >
        <Share2 /> Share live
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Radio className="size-4 text-success" /> Live report link
            </DialogTitle>
            <DialogDescription>Anyone with this link sees this campaign&apos;s report update live, without signing in. Phone numbers are partly hidden. Turn the link off at any time.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {token ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-2">
                <input readOnly value={url} aria-label="Live report link" className="min-w-0 flex-1 bg-transparent px-1 font-mono text-[13px] outline-none" onFocus={(e) => e.currentTarget.select()} />
                <CopyButton value={url} label="Copy link" />
              </div>
            ) : (
              <p className={cn("text-sm text-muted-foreground", pending && "animate-pulse")}>{pending ? "Creating the link…" : "The link is off."}</p>
            )}
          </DialogBody>
          <DialogFooter>
            {token ? (
              <>
                <Button variant="ghost" className="text-destructive" onClick={() => toggle(false)} loading={pending}>
                  <Link2Off /> Turn off link
                </Button>
                <Button asChild variant="outline" className={SHARE_STYLE}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> Open live report
                  </a>
                </Button>
              </>
            ) : (
              <Button variant="outline" className={SHARE_STYLE} onClick={() => toggle(true)} loading={pending}>
                <Share2 /> Create link
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
