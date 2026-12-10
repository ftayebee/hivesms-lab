import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Globe, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { DataTable, Pagination, parsePage } from "@/components/ui/table";
import { EmptyState, PageHeader, PermissionDenied } from "@/components/shared/states";
import { CopyButton } from "@/components/shared/copy-button";
import { tenantWithPermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/context";
import { laravelPage } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { getBrand } from "@/lib/brand";
import { formatBDT, formatDate } from "@/lib/format";
import { resellerCustomers, shareableSenderIds, whiteLabelOverview } from "@/features/white-label/laravel";
import { WL_STATUS_LABEL, WL_STATUS_TONE, type DnsTargets, type WhiteLabel } from "@/features/white-label/types";
import { AdjustBalanceDialog, ShareSenderIdsDialog, ApplyForm, BrandingForm, CancelRequestButton, PricingForm, ReactivateButton } from "@/features/white-label/components/white-label-forms";

export const metadata = { title: "White label" };

/**
 * White label (docs/26-white-label.md): apply for your own domain and brand, then run it — your
 * branding, your customers' prices and their balances. Hidden on a reseller's own domain.
 */
export default async function WhiteLabelPage({ searchParams }: PageProps<"/dashboard/white-label">) {
  if (!laravelEnabled("whiteLabel") || (await getBrand()).isWhiteLabel) notFound();
  const { ctx, allowed } = await tenantWithPermission("billing:read");
  if (!allowed) return <PermissionDenied permission="billing:read" />;
  const canManage = can(ctx, "billing:manage");
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const overview = await laravelPage(() => whiteLabelOverview());
  const wl = overview.whiteLabel;
  const live = wl && (wl.status === "APPROVED" || wl.status === "SUSPENDED");
  const [customers, senderIds] = live ? await laravelPage(() => Promise.all([resellerCustomers(page), shareableSenderIds()])) : [null, []];

  if (!overview.eligible) {
    return (
      <>
        <PageHeader title="White label" />
        <Alert tone="info" title="Not available for this account">
          Your account is provided by {overview.reseller?.brandName ?? "a reseller"}, so it cannot run its own white label.
        </Alert>
      </>
    );
  }

  const applying = !wl || wl.status === "REJECTED" || wl.status === "CANCELLED";

  return (
    <>
      <PageHeader
        title="White label"
        description="Run SMS under your own brand and domain. Your customers sign up on your domain, pay your prices and never see ours; every SMS goes through our network and is charged to you at your SMS price."
      />

      {applying ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem] [&>*]:min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>Apply for a white label</CardTitle>
              <CardDescription>We verify every request, including the domain, before it goes live. You see the full cost below before you submit.</CardDescription>
            </CardHeader>
            <CardContent>
              {wl?.status === "REJECTED" && (
                <Alert tone="danger" className="mb-5" title="Your last request was not approved">
                  {wl.reviewNote}
                </Alert>
              )}
              {canManage && overview.wholesale ? (
                <ApplyForm quotes={overview.quotes} wholesale={overview.wholesale} previous={wl} />
              ) : (
                <p className="text-sm text-muted-foreground">Ask an account owner or billing manager to apply.</p>
              )}
            </CardContent>
          </Card>
          <HowItWorks dns={overview.dns} />
        </div>
      ) : (
        wl && (
          <div className="grid gap-6">
            <StatusCard wl={wl} dns={overview.dns} canManage={canManage} />
            {live && customers && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="size-4" aria-hidden /> Your customers
                  </CardTitle>
                  <CardDescription>Accounts created on {wl.domain}. They pay you; add balance here once they have, and choose which of your sender IDs each one may use.</CardDescription>
                </CardHeader>
                <DataTable
                  caption="Your customers"
                  rows={customers.rows}
                  getKey={(r) => r.id}
                  empty={<EmptyState icon={Users} title="No customers yet" description={`Share https://${wl.domain}/register with your customers.`} />}
                  columns={[
                    { key: "name", header: "Customer", mobile: "title", cell: (r) => <span className="font-medium">{r.name}</span> },
                    { key: "email", header: "Billing email", cell: (r) => <span className="text-muted-foreground">{r.billingEmail ?? "—"}</span> },
                    { key: "status", header: "Status", cell: (r) => <Badge tone={r.status === "ACTIVE" ? "success" : "danger"}>{r.status.toLowerCase()}</Badge> },
                    { key: "since", header: "Joined", cell: (r) => <span className="text-muted-foreground">{formatDate(r.createdAt)}</span> },
                    { key: "balance", header: "Balance", align: "right", cell: (r) => <span className="tabular-nums">{formatBDT(r.balance)}</span> },
                    ...(canManage ? [{ key: "actions", header: <span className="sr-only">Actions</span>, align: "right" as const, cell: (r: (typeof customers.rows)[number]) => (
                            <span className="inline-flex gap-2">
                              <ShareSenderIdsDialog customer={r} senderIds={senderIds} />
                              <AdjustBalanceDialog customer={r} />
                            </span>
                          ),
                        },
                      ] : []),
                  ]}
                />
                <Pagination page={page} pageSize={customers.pageSize} total={customers.total} searchParams={sp} basePath="/dashboard/white-label" />
              </Card>
            )}
            {canManage && (
              <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
                <Card>
                  <CardHeader>
                    <CardTitle>Branding</CardTitle>
                    <CardDescription>Changes show on your domain within a minute.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <BrandingForm wl={wl} />
                  </CardContent>
                </Card>
                {overview.wholesale && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Your customers&apos; prices</CardTitle>
                      <CardDescription>What your customers pay per SMS segment. You pay your cost for every SMS they send; the difference is yours.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <PricingForm wl={wl} wholesale={overview.wholesale} />
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </div>
        )
      )}
    </>
  );
}

function StatusCard({ wl, dns, canManage }: { wl: WhiteLabel; dns: DnsTargets; canManage: boolean }) {
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <Globe className="size-4" aria-hidden /> {wl.brandName}
          </CardTitle>
          <CardDescription className="mt-1 break-all">
            {wl.status === "APPROVED" ? (
              <Link href={`https://${wl.domain}`} target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
                https://{wl.domain}
              </Link>
            ) : (
              wl.domain
            )}
            {wl.domainOption === "PURCHASE" && " · domain bought by us"}
          </CardDescription>
        </div>
        <Badge tone={WL_STATUS_TONE[wl.status]}>{WL_STATUS_LABEL[wl.status]}</Badge>
      </CardHeader>
      <CardContent className="grid gap-5">
        {wl.status === "PENDING" && (
          <Alert tone="info" title="We are verifying your request" action={canManage ? <CancelRequestButton /> : undefined}>
            On approval, {formatBDT(String(Number(wl.setupFee) + Number(wl.domainFee) + Number(wl.monthlyFee)))} (setup
            {Number(wl.domainFee) > 0 ? ", domain" : ""} and the first month) is taken from your wallet. Make sure your balance covers it.
          </Alert>
        )}
        {wl.status === "SUSPENDED" && (
          <Alert
            tone="danger"
            title={wl.suspendedBy === "BILLING" ? "Paused: the monthly fee could not be paid" : "Suspended by our team"}
            action={wl.suspendedBy === "BILLING" && canManage ? <ReactivateButton fee={wl.monthlyFee} /> : undefined}
          >
            {wl.suspendedBy === "BILLING"
              ? `Your domain shows our default brand until the ${formatBDT(wl.monthlyFee)} monthly fee is paid. Top up your wallet, then reactivate.`
              : (wl.reviewNote ?? "Contact support.")}
          </Alert>
        )}
        <dl className="grid gap-4 text-sm sm:grid-cols-4">
          <Stat label="Monthly fee" value={formatBDT(wl.monthlyFee)} />
          <Stat label="Paid until" value={wl.paidUntil ? formatDate(wl.paidUntil) : "—"} />
          <Stat label="Masking price" value={`BDT ${wl.customerMaskingRate}`} />
          <Stat label="Non-masking price" value={`BDT ${wl.customerNonMaskingRate}`} />
        </dl>
        {wl.domainOption === "OWNED" && <DnsInstructions domain={wl.domain} dns={dns} />}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function DnsInstructions({ domain, dns }: { domain: string; dns: DnsTargets }) {
  if (!dns.cname && !dns.ip) return null;
  return (
    <div className="rounded-lg border border-border bg-surface/60 p-4 text-sm">
      <p className="font-medium">Point your domain at us</p>
      <p className="mt-1 text-muted-foreground">Add this record at your domain provider. We issue the SSL certificate once it resolves.</p>
      <div className="mt-3 grid gap-2 font-mono text-xs">
        {dns.cname && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5">CNAME</span> {domain} → {dns.cname} <CopyButton value={dns.cname} />
          </div>
        )}
        {dns.ip && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5">A</span> {domain} → {dns.ip} <CopyButton value={dns.ip} />
          </div>
        )}
      </div>
    </div>
  );
}

function HowItWorks({ dns }: { dns: DnsTargets }) {
  const steps = [
    "Apply with your brand, domain and the prices you want to charge.",
    dns.cname ? `If you own the domain, point it at ${dns.cname}. If not, we buy it for you.` : "If you own the domain, we send you the DNS record to add. If not, we buy it for you.",
    "We verify the request and the domain, then take the setup fee from your wallet and put your brand live.",
    "Your customers sign up on your domain. They pay you; you add their balance from this page.",
    "Each SMS they send costs you your SMS price from your wallet. Keep it topped up, or their sending pauses.",
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>How it works</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3 text-sm">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              <span className="text-muted-foreground">{s}</span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
