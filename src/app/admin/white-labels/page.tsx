import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, Pagination, parsePage } from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shared/states";
import { StatusTabs } from "@/components/admin/status-tabs";
import { requirePlatform } from "@/lib/auth/session";
import { platformCan } from "@/lib/auth/permissions";
import { laravelPage } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { formatBDT, formatDateTime } from "@/lib/format";
import { adminWhiteLabelFees, adminWhiteLabels } from "@/features/white-label/laravel";
import { WL_STATUS_LABEL, WL_STATUS_TONE, type WhiteLabelStatus } from "@/features/white-label/types";
import { WhiteLabelFeesForm } from "@/features/white-label/components/admin-white-label";

export const metadata = { title: "White labels" };

const STATUSES: WhiteLabelStatus[] = ["PENDING", "APPROVED", "SUSPENDED", "REJECTED", "CANCELLED"];

export default async function AdminWhiteLabelsPage({ searchParams }: PageProps<"/admin/white-labels">) {
  if (!laravelEnabled("whiteLabel")) notFound();
  const session = await requirePlatform("admin:white_labels:review");
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const q = typeof sp.q === "string" && sp.q ? sp.q : undefined;
  const page = parsePage(sp.page);
  const [{ rows, total, pageSize }, fees] = await laravelPage(() => Promise.all([adminWhiteLabels({ status, q, page }), adminWhiteLabelFees()]));

  return (
    <>
      <PageHeader title="White labels" description="Resellers who run SMS under their own brand and domain. Verify the domain before approving: approval charges the fees and puts the brand live." />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Fees</CardTitle>
          <CardDescription>
            Shown to customers before they apply and locked into each request when submitted. Point reseller domains at{" "}
            <span className="font-mono">{[fees.dns.cname, fees.dns.ip].filter(Boolean).join(" / ") || "your server (set WHITE_LABEL_CNAME_TARGET)"}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WhiteLabelFeesForm fees={fees} canEdit={platformCan(session.user.platformRole, "admin:settings:manage")} />
        </CardContent>
      </Card>
      <StatusTabs basePath="/admin/white-labels" current={status} options={[{ label: "all" }, ...STATUSES.map((s) => ({ value: s, label: WL_STATUS_LABEL[s].toLowerCase() }))]} />
      <Card className="mb-4">
        <CardContent className="pt-5">
          <form className="flex gap-2" method="get">
            {status && <input type="hidden" name="status" value={status} />}
            <Input name="q" defaultValue={q} placeholder="Brand or domain" aria-label="Search" />
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <DataTable
          caption="White-label requests"
          rows={rows}
          getKey={(r) => r.id}
          empty={<EmptyState icon={Globe} title="No white labels" />}
          columns={[
            { key: "brand", header: "Brand", mobile: "title", cell: (r) => <Link href={`/admin/white-labels/${r.id}`} className="font-medium hover:text-primary">{r.brandName}</Link> },
            { key: "domain", header: "Domain", cell: (r) => <span className="font-mono text-xs">{r.domain}</span> },
            { key: "option", header: "Domain source", cell: (r) => <span className="text-muted-foreground">{r.domainOption === "PURCHASE" ? "We buy" : "Owned"}</span> },
            { key: "org", header: "Customer", cell: (r) => r.organization ? <Link href={`/admin/customers/${r.organization.id}`} className="hover:text-primary">{r.organization.name}</Link> : "—" },
            { key: "customers", header: "Their customers", align: "right", cell: (r) => r.customerCount },
            { key: "monthly", header: "Monthly", align: "right", cell: (r) => formatBDT(r.monthlyFee) },
            { key: "status", header: "Status", cell: (r) => <Badge tone={WL_STATUS_TONE[r.status]}>{WL_STATUS_LABEL[r.status]}</Badge> },
            { key: "updated", header: "Updated", cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(r.updatedAt)}</span> },
          ]}
        />
        <Pagination page={page} pageSize={pageSize} total={total} searchParams={sp} basePath="/admin/white-labels" />
      </Card>
    </>
  );
}
