import { notFound } from "next/navigation";
import { CalendarClock, Link2Off, Radio, Send, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination, parsePage } from "@/components/ui/table";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { Logo } from "@/components/shared/logo";
import { FlowScene } from "@/components/marketing/flow-scene";
import { isAppError } from "@/lib/errors";
import { formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { getBrand } from "@/lib/brand";
import { getT } from "@/i18n/server";
import { LaravelApiError } from "@/lib/laravel/errors";
import { reportCards } from "@/features/reports/cards";
import { liveReport } from "@/features/reports/laravel";
import { CampaignReportTable, DeliveryBar, ReportKpis } from "@/features/reports/components/campaign-report-view";

const LIVE = new Set(["SCHEDULED", "PROCESSING", "PAUSED"]);

/** Progress ring: share of recipients with a final outcome (delivered, failed or cancelled). */
function Ring({ value, label }: { value: number; label: string }) {
  const r = 52;
  const len = 2 * Math.PI * r;
  return (
    <div className="relative grid size-36 shrink-0 place-items-center">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-white/20" />
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-white transition-[stroke-dashoffset] duration-700" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(1, value))} />
      </svg>
      <div className="absolute text-center text-white">
        <div className="text-2xl font-semibold tabular">{formatPercent(value, "en", 0)}</div>
        <div className="text-[11px] uppercase tracking-wider text-white/75">{label}</div>
      </div>
    </div>
  );
}

export default async function LiveReportPage({ params, searchParams }: PageProps<"/live/[token]">) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const page = parsePage(sp.page);
  const [{ t }, brand, cards] = await Promise.all([getT(), getBrand(), reportCards()]);
  let r;
  try {
    r = await liveReport(token, page);
  } catch (err) {
    if ((isAppError(err) && err.code === "NOT_FOUND") || (err instanceof LaravelApiError && err.status === 404)) return <LinkOff brandName={brand.name} />;
    throw err;
  }
  if (!r.campaign) notFound();
  const c = r.campaign;
  const s = r.summary;
  const statusLabel = (v: string) => t.status[v as keyof typeof t.status] ?? v;
  const live = LIVE.has(c.status) || s.pending > 0;
  const finished = s.delivered + s.failed + s.cancelled;
  const deliveredRate = s.delivered + s.failed > 0 ? s.delivered / (s.delivered + s.failed) : 0;
  const now = new Date();

  return (
    <>
      {live && <AutoRefresh intervalMs={8000} />}
      {/* Same backdrop as the home page hero: navy gradient, faint grid, animated message network. */}
      <header className="mk-dark relative overflow-hidden text-white">
        <div aria-hidden className="mk-grid pointer-events-none absolute inset-0" />
        <FlowScene packets={false} className="pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="rounded-lg bg-white px-3 py-1.5 shadow-sm">
              <Logo />
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
              {live ? (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-70" />
                    <span className="relative inline-flex size-2 rounded-full bg-white" />
                  </span>
                  Live · updates automatically
                </>
              ) : (
                <>
                  <Radio className="size-3.5" /> Final report
                </>
              )}
            </span>
          </div>
          <div className="mt-10 flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#00d7fb]">Campaign report{r.organization ? ` · ${r.organization}` : ""}</p>
              <h1 className="mk-text-flow mt-2 w-fit text-3xl font-semibold tracking-tight sm:text-4xl">{c.name}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/85">
                <span className="inline-flex items-center gap-1.5">
                  <Send className="size-4" /> Sender <span className="font-mono font-medium text-white">{c.senderValue}</span>
                </span>
                <span>{c.kind === "DYNAMIC" ? "Dynamic SMS" : "Campaign"} · {c.smsType === "PROMOTIONAL" ? "Promotional" : "Transactional"}</span>
                {(c.startedAt ?? c.scheduledAt) && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="size-4" /> {c.startedAt ? "Started" : "Scheduled for"} {formatDateTime(new Date((c.startedAt ?? c.scheduledAt)!))}
                  </span>
                )}
                <span className="rounded-md bg-white px-1.5 py-0.5">
                  <StatusBadge status={c.status} label={statusLabel(c.status)} />
                </span>
              </div>
            </div>
            <div className="flex items-center gap-6">
              <Ring value={s.recipients ? finished / s.recipients : 0} label="complete" />
              <div className="hidden text-sm text-white/85 md:block">
                <div className="text-3xl font-semibold text-white tabular">{formatPercent(deliveredRate, "en", 1)}</div>
                delivery rate
                <div className="mt-2 text-xs text-white/70">
                  {formatNumber(finished)} of {formatNumber(s.recipients)} settled
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="main" className="relative mx-auto -mt-16 max-w-6xl px-4 pb-12 sm:px-8">
        <ReportKpis s={s} cards={cards} />

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Delivery breakdown</CardTitle>
            <CardDescription>Updated {formatDateTime(now)} (Asia/Dhaka)</CardDescription>
          </CardHeader>
          <CardContent>
            <DeliveryBar s={s} />
          </CardContent>
        </Card>

        <Card className="mt-6 overflow-hidden">
          <CardHeader>
            <CardTitle>Messages</CardTitle>
            <CardDescription>{formatNumber(r.total)} recipients · newest first · open a row to see its message</CardDescription>
          </CardHeader>
          {r.rows.length === 0 ? (
            <CardContent>
              <p className="py-8 text-center text-sm text-muted-foreground">Messages appear here as soon as sending starts.</p>
            </CardContent>
          ) : (
            <>
              <CampaignReportTable report={r} showCost={cards.cost} statusLabel={statusLabel} />
              <Pagination page={page} pageSize={r.pageSize} total={r.total} searchParams={sp} basePath={`/live/${token}`} />
            </>
          )}
        </Card>

        <footer className="mt-8 flex flex-col items-center gap-1 text-center text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" /> Read-only report shared by the campaign owner. They can turn this link off at any time.
          </span>
          <span>
            © {now.getFullYear()} {brand.name}
          </span>
        </footer>
      </main>
    </>
  );
}

function LinkOff({ brandName }: { brandName: string }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
          <Link2Off className="size-5" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">This report link is off</h1>
        <p className="mt-2 text-sm text-muted-foreground">The link is not valid or the campaign owner has turned it off. Ask them for a new link.</p>
        <p className="mt-6 text-xs text-muted-foreground">{brandName}</p>
      </div>
    </main>
  );
}
