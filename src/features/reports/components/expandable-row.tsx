"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** A report table row that opens to show the SMS that was sent. `first` is the first cell's content. */
export function ExpandableRow({ first, children, colSpan, message, recipient }: { first: ReactNode; children: ReactNode; colSpan: number; message: string; recipient: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <tr className={cn("cursor-pointer hover:bg-surface/60", open && "bg-surface/60")} onClick={() => setOpen(!open)}>
        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            aria-label={`${open ? "Hide" : "Show"} message sent to ${recipient}`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(!open);
            }}
            className="mr-2 inline-grid size-6 place-items-center rounded-md align-middle hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} />
          </button>
          {first}
        </td>
        {children}
      </tr>
      <tr id={id} hidden={!open}>
        <td colSpan={colSpan} className="bg-surface/60 px-4 pb-4 pt-1">
          <p className="text-xs font-medium text-muted-foreground">Message sent</p>
          <p className="mt-1.5 max-w-2xl whitespace-pre-wrap break-words rounded-lg border border-border bg-card p-3 text-sm">{message}</p>
        </td>
      </tr>
    </>
  );
}
