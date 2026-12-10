import Link from "next/link";
import { ArrowRight, CheckCheck, CircleAlert, Clock, Megaphone, Percent, Send, Wallet, Receipt, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { SmsQuantity } from "@/components/dashboard/sms-quantity";
import { Alert, Progress } from "@/components/ui/misc";
import { StatsCard } from "@/components/dashboard/stats-card";
import { StatusBreakdown } from "@/components/dashboard/status-breakdown";
import { CampaignPerformanceChart, SpendChart, UsageChart } from "@/components/dashboard/charts";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { EmptyState, PageHeader, PermissionDenied } from "@/components/shared/states";
import { tenantWithPermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/context";
import { getT } from "@/i18n/server";
import { fmt } from "@/i18n";
import { formatBDT, formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { parseRange } from "@/features/reports/range";
import { loadDashboard } from "@/features/reports/dashboard";
import { laravelPage } from "@/lib/laravel-api";
import { getBrand } from "@/lib/brand";

// A layout's title template only reaches child segments, so this page names the brand itself.
export async function generateMetadata() {
  const brand = await getBrand();
  return { title: brand.isWhiteLabel ? { absolute: `Dashboard | ${brand.name}` } : "Dashboard" };
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const sp = await searchParams;
  const { ctx, session, allowed } = await tenantWithPermission("dashboard:read");
  if (!allowed) return <PermissionDenied permission="dashboard:read" />;
  const { t, locale } = await getT();
  const range = parseRange(sp);
  const canBilling = can(ctx, "billing:read");

  const { totals, daily, spend, balance, recent, perf, txns } = await laravelPage(() => loadDashboard(ctx, range, canBilling));
  const firstName = session.user.name.split(" ")[0];
  const noData = totals.total === 0;
  const h = t.home;
  const presetKey = ({ today: "today", "7d": "d7", "30d": "d30", "90d": "d90" } as Record<string, "today" | "d7" | "d30" | "d90">)[range.key];
  const rangeLabel = presetKey ? t.range[presetKey] : range.label;

  return (
    <>
      <PageHeader
        title={fmt(sp.welcome === "1" || sp.joined === "1" ? h.welcome : h.welcomeBack, { name: firstName })}
        description={fmt(t.range.activityFor, { range: locale === "en" ? rangeLabel.toLowerCase() : rangeLabel })}
        actions={
          <>
            {can(ctx, "sms:send") && (
              <Button asChild>
                <Link href="/dashboard/send">
                  <Send /> {t.dashboardNav.send}
                </Link>
              </Button>
            )}
            {can(ctx, "campaigns:write") && (
              <Button asChild variant="secondary">
                <Link href="/dashboard/campaigns/new">
                  <Megaphone /> {h.newCampaign}
                </Link>
              </Button>
            )}
          </>
        }
      />
      {sp.welcome === "1" && (
        <Alert tone="success" className="mb-6" title={h.readyTitle}>
          {h.readyBody}
        </Alert>
      )}
      {sp.verified === "1" && (
        <Alert tone="success" className="mb-6">
          {h.emailVerified}
        </Alert>
      )}
      {balance && balance.balance.lt(balance.lowBalanceThreshold) && (
        <Alert
          tone="warning"
          className="mb-6"
          title={h.lowBalance}
          action={
            <Button asChild size="sm" variant="secondary">
              <Link href="/dashboard/wallet">{h.addBalance}</Link>
            </Button>
          }
        >
          {fmt(h.lowBalanceBody, { balance: formatBDT(balance.balance.toString(), locale) })}
        </Alert>
      )}

      <div className="mb-6">
        <DateRangeFilter current={range.key} />
      </div>

      {balance && (
        <section aria-label={h.smsQuantity} className="mb-4 grid gap-4 md:grid-cols-2">
          <StatsCard
            label={h.currentBalance}
            value={formatBDT(balance.balance.toString(), locale)}
            icon={Wallet}
            tone="accent"
            hint={fmt(h.planHint, { plan: balance.planName, rate: formatBDT(balance.rate.toString(), locale) })}
          />
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>{h.smsQuantity}</CardTitle>
              <CardDescription>{h.smsQuantityHint}</CardDescription>
            </CardHeader>
            <CardContent>
              <SmsQuantity masking={formatNumber(balance.maskingCredits, locale)} nonMasking={formatNumber(balance.credits, locale)} labels={{ masking: h.masking, nonMasking: h.nonMasking }} />
            </CardContent>
          </Card>
        </section>
      )}

      <section aria-label={h.totalSent} className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatsCard label={h.totalSent} value={formatNumber(totals.total, locale)} icon={Send} hint={fmt(h.segments, { count: formatNumber(totals.segments, locale) })} />
        <StatsCard label={h.delivered} value={formatNumber(totals.delivered, locale)} icon={CheckCheck} tone="success" hint={h.deliveredHint} />
        <StatsCard label={h.failed} value={formatNumber(totals.failed, locale)} icon={CircleAlert} tone="danger" hint={h.failedHint} />
        <StatsCard label={h.pending} value={formatNumber(totals.pending, locale)} icon={Clock} tone="primary" hint={h.pendingHint} />
        <StatsCard label={h.deliveryRate} value={totals.deliveryRate === null ? "-" : formatPercent(totals.deliveryRate, locale)} icon={Percent} tone="success" hint={h.deliveryRateHint} />
        {spend && <StatsCard label={h.spending} value={formatBDT(spend.net.toString(), locale)} icon={Coins} tone="warning" hint={fmt(h.refunded, { amount: formatBDT(spend.refunded.toString(), locale) })} />}
        {!balance && <StatsCard label={h.campaigns} value={formatNumber(recent.length, locale)} icon={Megaphone} hint={h.recent} />}
      </section>

      {noData ? (
        <Card className="mt-6">
          <EmptyState
            icon={Send}
            title={h.noMessages}
            description={h.noMessagesBody}
            action={
              can(ctx, "sms:send") ? (
                <Button asChild>
                  <Link href="/dashboard/send">{h.sendFirst}</Link>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>{h.usageTitle}</CardTitle>
              <CardDescription>{h.usageHint}</CardDescription>
            </CardHeader>
            <CardContent>
              <UsageChart data={daily} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{h.deliveryStatus}</CardTitle>
              <CardDescription>{fmt(h.messagesCount, { count: formatNumber(totals.total, locale) })}</CardDescription>
            </CardHeader>
            <CardContent>
              <StatusBreakdown delivered={totals.delivered} pending={totals.pending} failed={totals.failed} locale={locale} labels={{ delivered: h.delivered, pending: h.pending, failed: h.failed, empty: h.noMessages }} />
              <Button asChild variant="link" className="mt-4">
                <Link href={`/dashboard/reports?range=${range.key}`}>
                  {h.openReports} <ArrowRight />
                </Link>
              </Button>
            </CardContent>
          </Card>
          {spend && (
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>{h.spending}</CardTitle>
                <CardDescription>{h.spendHint}</CardDescription>
              </CardHeader>
              <CardContent>
                <SpendChart data={daily} />
              </CardContent>
            </Card>
          )}
          <Card className={spend ? "" : "xl:col-span-3"}>
            <CardHeader>
              <CardTitle>{h.campaignPerformance}</CardTitle>
              <CardDescription>{h.campaignPerformanceHint}</CardDescription>
            </CardHeader>
            <CardContent>
              {perf.length ? (
                <CampaignPerformanceChart
                  data={perf.map((c) => ({ name: c.name, delivered: c.deliveredCount, failed: c.failedCount, pending: Math.max(0, c.submittedCount - c.deliveredCount - c.failedCount) }))}
                />
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">{h.noCampaignsPeriod}</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{h.recentCampaigns}</CardTitle>
            <Link href="/dashboard/campaigns" className="text-sm font-medium text-primary hover:underline">
              {t.common.viewAll}
            </Link>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {recent.length ? (
              <ul className="divide-y divide-border">
                {recent.map((c) => {
                  const total = Math.max(1, c.recipientCount);
                  return (
                    <li key={c.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <Link href={`/dashboard/campaigns/${c.id}`} className="truncate text-sm font-medium hover:text-primary">
                          {c.name}
                        </Link>
                        <StatusBadge status={c.status} label={t.status[c.status as keyof typeof t.status]} />
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <Progress value={c.deliveredCount} max={total} label={`${c.name} delivered`} tone="success" className="flex-1" />
                        <span className="w-28 text-right text-xs text-muted-foreground tabular">
                          {formatNumber(c.deliveredCount, locale)} / {formatNumber(c.recipientCount, locale)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {c.scheduledAt && c.status === "SCHEDULED" ? fmt(h.scheduled, { date: formatDateTime(c.scheduledAt, locale) }) : fmt(h.createdOn, { date: formatDate(c.createdAt, locale) })}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={Megaphone} title={h.noCampaigns} description={h.noCampaignsBody} className="py-8" />
            )}
          </CardContent>
        </Card>
        {canBilling && (
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{h.recentTransactions}</CardTitle>
              <Link href="/dashboard/transactions" className="text-sm font-medium text-primary hover:underline">
                {t.common.viewAll}
              </Link>
            </CardHeader>
            <CardContent className="px-0 pb-2">
              {txns.length ? (
                <ul className="divide-y divide-border">
                  {txns.map((tx) => (
                    <li key={tx.id} className="flex items-center gap-3 px-5 py-3">
                      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${tx.type === "CREDIT" ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"}`}>
                        <Receipt className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{tx.description}</p>
                        <p className="text-xs text-muted-foreground">{formatDateTime(tx.createdAt, locale)}</p>
                      </div>
                      <span className={`text-sm font-medium tabular ${tx.type === "CREDIT" ? "text-success" : ""}`}>
                        {tx.type === "CREDIT" ? "+" : "−"}
                        {formatBDT(tx.amount.toString(), locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={Wallet} title={h.noTransactions} description={h.noTransactionsBody} className="py-8" />
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
