import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/states";
import { requirePlatform } from "@/lib/auth/session";
import { platformCan } from "@/lib/auth/permissions";
import { laravelPage } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { formatBDT, formatDate, formatDateTime } from "@/lib/format";
import { adminWhiteLabel } from "@/features/white-label/laravel";
import { WL_STATUS_LABEL, WL_STATUS_TONE } from "@/features/white-label/types";
import { WhiteLabelReview } from "@/features/white-label/components/admin-white-label";

export const metadata = { title: "White label" };

export default async function AdminWhiteLabelPage({ params }: PageProps<"/admin/white-labels/[id]">) {
  if (!laravelEnabled("whiteLabel")) notFound();
  const session = await requirePlatform("admin:white_labels:review");
  const { id } = await params;
  const wl = await laravelPage(() => adminWhiteLabel(id));
  const due = String(Number(wl.setupFee) + Number(wl.domainFee) + Number(wl.monthlyFee));
  const rows: Array<[string, React.ReactNode]> = [
    ["Customer", wl.organization ? <Link href={`/admin/customers/${wl.organization.id}`} className="text-primary hover:underline">{wl.organization.name}</Link> : "—"],
    ["Domain", <span key="d" className="font-mono">{wl.domain}</span>],
    ["Domain source", wl.domainOption === "PURCHASE" ? "Customer asked us to buy it" : "Customer owns it (must point it at us)"],
    ["Brand colour", wl.primaryColor ? <span key="c" className="inline-flex items-center gap-2 font-mono"><span className="size-4 rounded border border-border" style={{ background: wl.primaryColor }} />{wl.primaryColor}</span> : "Default"],
    // eslint-disable-next-line @next/next/no-img-element -- reseller logos come from the API, any size
    ["Logo", wl.logoUrl ? <img key="l" src={wl.logoUrl} alt="Logo" className="h-10 w-auto rounded border border-border bg-white p-1" /> : "None"],
    ["Support", [wl.supportEmail, wl.supportPhone].filter(Boolean).join(" · ") || "—"],
    ["Customer prices", `Masking BDT ${wl.customerMaskingRate} · Non-masking BDT ${wl.customerNonMaskingRate}`],
    ["Fees (locked at request)", `Setup ${formatBDT(wl.setupFee)} · Domain ${formatBDT(wl.domainFee)} · Monthly ${formatBDT(wl.monthlyFee)}`],
    ["Due on approval", formatBDT(due)],
    ["Paid until", wl.paidUntil ? formatDate(wl.paidUntil) : "—"],
    ["Their customers", String(wl.customerCount)],
    ["Customer note", wl.note ?? "—"],
    ["Review", wl.reviewedAt ? `${wl.reviewedBy ?? "Staff"}, ${formatDateTime(wl.reviewedAt)}${wl.reviewNote ? `: ${wl.reviewNote}` : ""}` : "—"],
    ["Submitted", formatDateTime(wl.createdAt)],
  ];

  return (
    <>
      <PageHeader title={wl.brandName} description={wl.domain} back={{ href: "/admin/white-labels", label: "White labels" }} />
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem] [&>*]:min-w-0">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Request</CardTitle>
            <Badge tone={WL_STATUS_TONE[wl.status]}>{WL_STATUS_LABEL[wl.status]}</Badge>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border text-sm">
              {rows.map(([k, v], i) => (
                <div key={i} className="grid gap-1 py-2.5 sm:grid-cols-[12rem_1fr]">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Decision</CardTitle>
          </CardHeader>
          <CardContent>
            <WhiteLabelReview id={wl.id} status={wl.status} canApprove={platformCan(session.user.platformRole, "admin:white_labels:approve")} dueOnApproval={formatBDT(due)} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
