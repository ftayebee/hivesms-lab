import Link from "next/link";
import { CheckCheck, CircleAlert, Clock, Coins, Layers, Users } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { formatBDT, formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { formatBdPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { ExpandableRow } from "./expandable-row";
import type { ReportCards } from "../cards";
import type { CampaignReport, CampaignReportRow, ReportCounters } from "../laravel";

/** Shared by the dashboard's detailed campaign report and the public live report. */

export function formatLabel(r: Pick<CampaignReportRow, "encoding" | "smsType">) {
  return { format: r.encoding === "UCS2" ? "Unicode" : "Text", type: r.smsType === "PROMOTIONAL" ? "Promotional" : "Transactional" };
}

const KPI_TONES = {
  neutral: "bg-muted text-foreground",
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  danger: "bg-destructive-soft text-destructive",
  warning: "bg-warning-soft text-warning",
} as const;

export function ReportKpis({ s, cards, className }: { s: ReportCounters; cards: ReportCards; className?: string }) {
  const settled = s.delivered + s.failed;
  const items = [
    { key: "recipients" as const, label: "Recipients", value: formatNumber(s.recipients), hint: `${formatNumber(s.segments)} segments`, icon: Users, tone: "primary" as const },
    { key: "delivered" as const, label: "Delivered", value: formatNumber(s.delivered), hint: settled ? `${formatPercent(s.delivered / settled)} of settled` : "Waiting for reports", icon: CheckCheck, tone: "success" as const },
    { key: "failed" as const, label: "Failed", value: formatNumber(s.failed), hint: s.cancelled ? `${formatNumber(s.cancelled)} cancelled` : "Refunded per policy", icon: CircleAlert, tone: "danger" as const },
    { key: "pending" as const, label: "Pending", value: formatNumber(s.pending), hint: "Awaiting delivery reports", icon: Clock, tone: "warning" as const },
    { key: "segments" as const, label: "Segments", value: formatNumber(s.segments), hint: s.recipients ? `${(s.segments / s.recipients).toFixed(2)} per message` : "-", icon: Layers, tone: "neutral" as const },
    { key: "cost" as const, label: "Total cost", value: formatBDT(s.cost ?? 0), hint: "Net of refunds", icon: Coins, tone: "primary" as const },
  ].filter((k) => cards[k.key]);
  if (items.length === 0) return null;
  return (
    <section aria-label="Summary" className={cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none", className)}>
      {items.map((k) => (
        <div key={k.label} className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
            <span className={cn("grid size-7 place-items-center rounded-lg", KPI_TONES[k.tone])}>
              <k.icon className="size-3.5" />
            </span>
          </div>
          <div className="mt-2 text-xl font-semibold tracking-tight tabular">{k.value}</div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{k.hint}</div>
        </div>
      ))}
    </section>
  );
}

/** Stacked delivered / failed / pending bar. */
export function DeliveryBar({ s }: { s: ReportCounters }) {
  const total = Math.max(1, s.recipients);
  const parts = [
    { key: "Delivered", n: s.delivered, cls: "bg-success" },
    { key: "Failed", n: s.failed, cls: "bg-destructive" },
    { key: "Pending", n: s.pending, cls: "bg-warning" },
    { key: "Cancelled", n: s.cancelled, cls: "bg-muted-foreground/40" },
  ].filter((p) => p.n > 0);
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={parts.map((p) => `${p.key} ${p.n}`).join(", ") || "No messages yet"}>
        {parts.map((p) => (
          <div key={p.key} className={cn("h-full transition-[width] duration-700", p.cls)} style={{ width: `${(p.n / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", p.cls)} />
            {p.key} <span className="font-medium text-foreground tabular">{formatNumber(p.n)}</span>
            <span className="tabular">({formatPercent(p.n / total)})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const HEADERS = ["Time", "Recipient", "Message format", "Sender ID", "Segments", "Cost", "Status"];

export function CampaignReportTable({ report, showCost, statusLabel, linkMessages = false }: { report: CampaignReport; showCost: boolean; statusLabel: (s: string) => string; linkMessages?: boolean }) {
  const headers = HEADERS.filter((h) => showCost || h !== "Cost");
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Messages of this campaign</caption>
        <thead className="bg-surface/70">
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col" className={cn("h-10 whitespace-nowrap border-y border-border px-4 text-xs font-medium text-muted-foreground", h === "Segments" || h === "Cost" ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {report.rows.map((m) => {
            const f = formatLabel(m);
            const phone = formatBdPhone(m.to);
            const time = formatDateTime(new Date(m.time));
            const cells = (
              <>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px]">
                  {linkMessages ? (
                    <Link href={`/dashboard/reports/messages/${m.id}`} className="hover:text-primary hover:underline">
                      {phone}
                    </Link>
                  ) : (
                    phone
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5">
                  <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium", f.format === "Unicode" ? "bg-accent-soft text-accent" : "bg-muted text-foreground")}>{f.format}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">{f.type}</span>
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{m.senderValue}</td>
                <td className="px-4 py-2.5 text-right tabular">{m.segments}</td>
                {showCost && (
                  <td className="whitespace-nowrap px-4 py-2.5 text-right tabular">
                    {formatBDT(m.cost ?? 0)}
                    {m.refunded && <span className="ml-1 text-xs text-muted-foreground">(refunded)</span>}
                  </td>
                )}
                <td className="px-4 py-2.5" title={m.error ?? undefined}>
                  <StatusBadge status={m.status} label={statusLabel(m.status)} />
                </td>
              </>
            );
            if (m.message !== undefined) {
              return (
                <ExpandableRow key={m.id} first={time} message={m.message} recipient={phone} colSpan={headers.length}>
                  {cells}
                </ExpandableRow>
              );
            }
            return (
              <tr key={m.id} className="hover:bg-surface/60">
                <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular">{time}</td>
                {cells}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
