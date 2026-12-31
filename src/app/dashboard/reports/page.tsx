import Link from "next/link";
import { BarChart3, CheckCheck, CircleAlert, Clock, Download, Send, Sigma } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";
import { Pagination, parsePage } from "@/components/ui/table";
import { StatsCard } from "@/components/dashboard/stats-card";
import { UsageChart } from "@/components/dashboard/charts";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { EmptyState, PageHeader, PermissionDenied } from "@/components/shared/states";
import { tenantWithPermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/context";
import { formatBDT, formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { getT } from "@/i18n/server";
import { parseRange } from "@/features/reports/range";
import { reportFiltersSchema } from "@/features/reports/messages";
import { loadReportsPage } from "@/features/reports/page-data";
import { reportCards } from "@/features/reports/cards";
import { laravelPage } from "@/lib/laravel-api";
import { campaignGroups } from "@/features/reports/laravel";
import { ReportRowActions } from "@/features/reports/components/report-actions";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/dashboard/reports">) {
  const sp = await searchParams;
  const { ctx, allowed } = await tenantWithPermission("reports:read");
  if (!allowed) return <PermissionDenied permission="reports:read" />;
  const { t } = await getT();
  const range = parseRange(sp);
  const rawFilters = reportFiltersSchema.parse(sp);
  const page = parsePage(sp.page);

  const [{ totals, daily, operators, failures, campaigns, senders }, groups, cards] = await laravelPage(() => Promise.all([loadReportsPage(ctx, range, rawFilters, page), campaignGroups(range, rawFilters, page), reportCards()]));
  const canShare = can(ctx, "reports:export");
  const rangeQs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => typeof v === "string" && ["range", "from", "to"].includes(k)) as [string, string][]).toString();
  const statusLabel = (s: string) => t.status[s as keyof typeof t.status] ?? s;
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => typeof v === "string" && k !== "page") as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Reports"
        description={`Delivery reports for ${range.label.toLowerCase()} · Asia/Dhaka`}
        actions={
          can(ctx, "reports:export") ? (
            <Button asChild variant="secondary">
              <a href={`/api/v1/app/reports/export${qs ? `?${qs}` : ""}`}>
                <Download /> Download CSV
              </a>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4">
        <DateRangeFilter current={range.key} />
      </div>
      <form method="get" data-slot="card" className="mb-6 grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6" aria-label="Report filters">
        {typeof sp.range === "string" && <input type="hidden" name="range" value={sp.range} />}
        {typeof sp.from === "string" && <input type="hidden" name="from" value={sp.from} />}
        {typeof sp.to === "string" && <input type="hidden" name="to" value={sp.to} />}
        <label className="sr-only" htmlFor="r-campaign">
          Campaign
        </label>
        <NativeSelect id="r-campaign" name="campaign" defaultValue={rawFilters.campaign ?? ""} className="lg:col-span-2">
          <option value="">All campaigns and API</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <label className="sr-only" htmlFor="r-sender">
          Sender ID
        </label>
        <NativeSelect id="r-sender" name="sender" defaultValue={rawFilters.sender ?? ""}>
          <option value="">All senders</option>
          {senders.map((s) => (
            <option key={s.senderValue} value={s.senderValue}>
              {s.senderValue}
            </option>
          ))}
        </NativeSelect>
        <label className="sr-only" htmlFor="r-status">
          Status
        </label>
        <NativeSelect id="r-status" name="status" defaultValue={rawFilters.status ?? ""}>
          <option value="">Any status</option>
          {["QUEUED", "SUBMITTED", "DELIVERED", "FAILED", "REJECTED", "EXPIRED", "CANCELLED"].map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </NativeSelect>
        <label className="sr-only" htmlFor="r-recipient">
          Recipient
        </label>
        <Input id="r-recipient" name="recipient" defaultValue={rawFilters.recipient} placeholder="Recipient number" inputMode="tel" />
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="flex-1">
            Apply
          </Button>
          <Button asChild variant="ghost">
            <Link href={`/dashboard/reports?range=${range.key === "custom" ? "30d" : range.key}`}>Reset</Link>
          </Button>
        </div>
      </form>

      <section aria-label="Totals" className="grid grid-cols-2 gap-4 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
        {cards.recipients && <StatsCard label="Total" value={formatNumber(totals.total)} icon={Sigma} hint={`${formatNumber(totals.segments)} segments`} />}
        {cards.accepted && <StatsCard label="Sent" value={formatNumber(totals.total - totals.queued)} icon={Send} hint="Left the queue" />}
        {cards.delivered && <StatsCard label="Delivered" value={formatNumber(totals.delivered)} icon={CheckCheck} tone="success" hint={totals.deliveryRate === null ? "-" : `${formatPercent(totals.deliveryRate)} rate`} />}
        {cards.failed && <StatsCard label="Failed" value={formatNumber(totals.failed)} icon={CircleAlert} tone="danger" />}
        {cards.pending && <StatsCard label="Pending" value={formatNumber(totals.pending)} icon={Clock} tone="primary" />}
      </section>

      {totals.total === 0 ? (
        <Card className="mt-6">
          <EmptyState icon={BarChart3} title="No messages match these filters" description="Change the date range or filters." />
        </Card>
      ) : (
        <>
          <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>Messages per day</CardTitle>
                <CardDescription>By current delivery status</CardDescription>
              </CardHeader>
              <CardContent>
                <UsageChart data={daily} height={240} />
              </CardContent>
            </Card>
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>By operator</CardTitle>
                  <CardDescription>By number prefix; ported numbers may differ</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3 text-sm">
                    {operators.map((o) => (
                      <li key={o.operator}>
                        <div className="flex justify-between gap-2">
                          <span>{o.operator}</span>
                          <span className="tabular text-muted-foreground">
                            {formatNumber(o.total)} · {formatPercent(o.total ? o.delivered / o.total : 0)} delivered
                          </span>
                        </div>
                        <Progress className="mt-1" value={o.delivered} max={Math.max(1, o.total)} label={`${o.operator} delivered share`} tone="success" />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
              {failures.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Top failure reasons</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm">
                      {failures.map((f) => (
                        <li key={f.reason} className="flex justify-between gap-3">
                          <span className="text-muted-foreground">{f.reason}</span>
                          <span className="font-medium tabular">{formatNumber(f.count)}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>

          <Card className="mt-6">
            <CardHeader className="flex-row items-end justify-between gap-4">
              <div>
                <CardTitle>Campaign reports</CardTitle>
                <CardDescription>
                  {formatNumber(groups.total)} {groups.total === 1 ? "campaign" : "campaigns"} with messages in this period · standard, dynamic and API sends
                </CardDescription>
              </div>
            </CardHeader>
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Reports grouped by campaign</caption>
                <thead className="bg-surface/70">
                  <tr>
                    {["Campaign", "Sender ID", "Recipients", "Delivery", ...(cards.cost ? ["Total cost"] : []), ""].map((h, i) => (
                      <th key={h || i} scope="col" className={`h-10 whitespace-nowrap border-y border-border px-4 text-xs font-medium text-muted-foreground ${i >= 2 && h ? "text-right" : "text-left"}`}>
                        {h || <span className="sr-only">Actions</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {groups.rows.map((g) => {
                    const done = g.delivered + g.failed;
                    return (
                      <tr key={g.key} className="hover:bg-surface/60">
                        <td className="max-w-72 px-4 py-3">
                          {g.campaign ? (
                            <Link href={`/dashboard/campaigns/${g.campaign.id}`} className="block truncate font-medium hover:text-primary">
                              {g.campaign.name}
                            </Link>
                          ) : (
                            <span className="font-medium">API &amp; single sends</span>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone={g.key === "api" ? "outline" : g.campaign?.kind === "DYNAMIC" ? "primary" : "neutral"}>{g.key === "api" ? "API" : g.campaign?.kind === "DYNAMIC" ? "Dynamic SMS" : "Campaign"}</Badge>
                            {g.campaign && <StatusBadge status={g.campaign.status} label={statusLabel(g.campaign.status)} />}
                            {g.lastAt && <span className="text-xs text-muted-foreground">{formatDateTime(new Date(g.lastAt))}</span>}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{g.campaign?.senderValue ?? "Various"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="font-semibold tabular">{formatNumber(g.recipients)}</div>
                          <div className="text-xs text-muted-foreground tabular">{formatNumber(g.segments)} segments</div>
                        </td>
                        <td className="min-w-44 px-4 py-3">
                          <div className="flex justify-end gap-2 text-xs tabular">
                            <span className="text-success">{formatNumber(g.delivered)} delivered</span>
                            {g.failed > 0 && <span className="text-destructive">{formatNumber(g.failed)} failed</span>}
                            {g.pending > 0 && <span className="text-muted-foreground">{formatNumber(g.pending)} pending</span>}
                          </div>
                          <Progress className="mt-1.5" value={g.delivered} max={Math.max(1, done + g.pending)} label={`${g.campaign?.name ?? "API"} delivered share`} tone="success" />
                        </td>
                        {cards.cost && <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular">{formatBDT(g.cost ?? 0)}</td>}
                        <td className="px-4 py-3">
                          <ReportRowActions
                            viewHref={g.campaign ? `/dashboard/reports/campaigns/${g.campaign.id}` : `/dashboard/reports/campaigns/api${rangeQs ? `?${rangeQs}` : ""}`}
                            campaignId={g.campaign?.id ?? null}
                            shareToken={g.shareToken}
                            canShare={canShare}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={25} total={groups.total} searchParams={sp} basePath="/dashboard/reports" />
          </Card>
        </>
      )}
    </>
  );
}
