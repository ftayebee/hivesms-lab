import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Inbox, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination, parsePage } from "@/components/ui/table";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { EmptyState, PageHeader, PermissionDenied } from "@/components/shared/states";
import { tenantWithPermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/context";
import { isAppError } from "@/lib/errors";
import { formatDateTime, formatNumber } from "@/lib/format";
import { getT } from "@/i18n/server";
import { laravelPage } from "@/lib/laravel-api";
import { parseRange } from "@/features/reports/range";
import { reportCards } from "@/features/reports/cards";
import { campaignReport } from "@/features/reports/laravel";
import { CampaignReportTable, DeliveryBar, ReportKpis } from "@/features/reports/components/campaign-report-view";
import { ShareLiveReport, VIEW_STYLE } from "@/features/reports/components/report-actions";

export const metadata = { title: "Campaign report" };

const LIVE = new Set(["SCHEDULED", "PROCESSING", "PAUSED"]);

export default async function CampaignReportPage({ params, searchParams }: PageProps<"/dashboard/reports/campaigns/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { ctx, allowed } = await tenantWithPermission("reports:read");
  if (!allowed) return <PermissionDenied permission="reports:read" />;
  const [{ t }, cards] = await Promise.all([getT(), laravelPage(() => reportCards())]);
  const page = parsePage(sp.page);
  const isApi = id === "api";
  const range = isApi ? parseRange(sp) : undefined;
  let r;
  try {
    r = await laravelPage(() => campaignReport(id, page, range));
  } catch (err) {
    if (isAppError(err) && err.code === "NOT_FOUND") notFound();
    throw err;
  }
  const statusLabel = (s: string) => t.status[s as keyof typeof t.status] ?? s;
  const c = r.campaign;
  const live = (c && LIVE.has(c.status)) || r.summary.pending > 0;

  return (
    <>
      {live && <AutoRefresh intervalMs={6000} />}
      <PageHeader
        back={{ href: "/dashboard/reports", label: "Reports" }}
        title={c ? c.name : "API & single sends"}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {c ? (
              <>
                <StatusBadge status={c.status} label={statusLabel(c.status)} />
                <Badge tone={c.kind === "DYNAMIC" ? "primary" : "neutral"}>{c.kind === "DYNAMIC" ? "Dynamic SMS" : "Campaign"}</Badge>
                <span>
                  Sender <span className="font-mono text-foreground">{c.senderValue}</span> · {c.smsType === "PROMOTIONAL" ? "Promotional" : "Transactional"}
                  {c.startedAt && <> · Started {formatDateTime(new Date(c.startedAt))}</>}
                </span>
              </>
            ) : (
              <span>Messages sent through the API or one at a time · {range?.label}</span>
            )}
            {live && (
              <span className="inline-flex items-center gap-1.5 text-success">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-success" />
                </span>
                Updating live
              </span>
            )}
          </span>
        }
        actions={
          c && (
            <>
              <Button asChild variant="outline" className={VIEW_STYLE}>
                <Link href={`/dashboard/campaigns/${id}`}>
                  <Megaphone /> Open campaign
                </Link>
              </Button>
              {can(ctx, "reports:export") && (
                <>
                  <Button asChild variant="secondary">
                    <a href={`/api/v1/app/campaigns/${id}/export`}>
                      <Download /> CSV
                    </a>
                  </Button>
                  <ShareLiveReport campaignId={id} shareToken={r.shareToken ?? null} size="md" />
                </>
              )}
            </>
          )
        }
      />

      <ReportKpis s={r.summary} cards={cards} />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Delivery</CardTitle>
          <CardDescription>
            {c && c.skippedCount > 0 ? `${formatNumber(c.skippedCount)} numbers were skipped before sending (invalid, duplicate or opted out). ` : ""}
            Last message {r.summary.lastAt ? formatDateTime(new Date(r.summary.lastAt)) : "-"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeliveryBar s={r.summary} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Messages</CardTitle>
          <CardDescription>{formatNumber(r.total)} recipients · newest first</CardDescription>
        </CardHeader>
        {r.rows.length === 0 ? (
          <EmptyState icon={Inbox} title="No messages yet" description={c?.status === "SCHEDULED" ? "Messages appear here once the campaign starts." : "Nothing was sent in this period."} />
        ) : (
          <>
            <CampaignReportTable report={r} showCost={cards.cost} statusLabel={statusLabel} linkMessages />
            <Pagination page={page} pageSize={r.pageSize} total={r.total} searchParams={sp} basePath={`/dashboard/reports/campaigns/${id}`} />
          </>
        )}
      </Card>
    </>
  );
}
