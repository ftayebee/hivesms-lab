import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/states";
import { requireTenant } from "@/lib/auth/session";
import { can } from "@/lib/auth/context";
import { formatNumber, formatRelative } from "@/lib/format";
import { getT } from "@/i18n/server";
import { fmt } from "@/i18n";
import { phoneVerificationEnabled } from "@/features/auth/service";
import { getNotificationPrefs, getOrganizationSettings, getProfile, listSessions } from "@/features/settings/service";
import { LeaveOrganizationButton, NotificationPrefsForm, OrganizationForm, PasswordForm, ProfileForm, SessionsList } from "@/features/settings/components/settings-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const sp = await searchParams;
  const { ctx, session } = await requireTenant();
  const [user, org, sessions, prefs] = await Promise.all([
    getProfile(session.user.id),
    getOrganizationSettings(ctx),
    listSessions(session.user.id),
    getNotificationPrefs(session.user.id),
  ]);
  const canManage = can(ctx, "settings:manage");
  const { t, locale } = await getT();
  const s = t.settings;
  const sections = [
    { id: "profile", label: s.profile },
    { id: "security", label: s.security },
    { id: "organization", label: s.organization },
    { id: "notifications", label: s.notifications },
  ];

  return (
    <>
      <PageHeader title={s.title} />
      {sp.phone === "verified" && (
        <Alert tone="success" className="mb-6">
          {s.phoneVerifiedAlert}
        </Alert>
      )}
      <div className="grid gap-8 lg:grid-cols-[12rem_1fr] [&>*]:min-w-0">
        <nav aria-label={s.sections} className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {sections.map((sec) => (
              <li key={sec.id}>
                <a href={`#${sec.id}`} className="block whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  {sec.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          <Card id="profile" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>{s.profile}</CardTitle>
            </CardHeader>
            <CardContent>
              <ProfileForm user={user} phoneVerification={phoneVerificationEnabled()} t={s} />
              {user.phone && (
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm">
                  {user.phoneVerifiedAt ? (
                    <span className="flex items-center gap-1.5 text-success">
                      <CheckCircle2 className="size-4" aria-hidden /> {s.phoneVerified}
                    </span>
                  ) : phoneVerificationEnabled() ? (
                    <>
                      <span className="text-muted-foreground">{s.phoneNotVerified}</span>
                      <Button asChild size="sm" variant="secondary">
                        <Link href="/dashboard/settings/verify-phone">{s.verifyNow}</Link>
                      </Button>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{s.phoneVerificationOff}</span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card id="security" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>{s.security}</CardTitle>
              <CardDescription>{s.securityHint}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <PasswordForm t={s} />
              <div>
                <h3 className="mb-2 text-sm font-semibold">{s.activeSessions}</h3>
                <SessionsList sessions={sessions.map((x) => ({ id: x.id, ipAddress: x.ipAddress, userAgent: x.userAgent, lastSeenLabel: formatRelative(x.lastSeenAt, locale) }))} currentId={session.sessionId} t={s} />
              </div>
            </CardContent>
          </Card>

          <Card id="organization" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>{s.organization}</CardTitle>
              {!canManage && <CardDescription>{s.ownersOnly}</CardDescription>}
            </CardHeader>
            <CardContent className="space-y-6">
              <OrganizationForm org={org} disabled={!canManage} t={s} />
              <div className="rounded-lg bg-surface p-4 text-sm">
                <h3 className="font-semibold">{s.sendingLimits}</h3>
                <p className="mt-1 text-muted-foreground">
                  {fmt(s.limitsBody, { daily: formatNumber(org.dailySendLimit, locale), monthly: formatNumber(org.monthlySendLimit, locale), review: org.requireCampaignReview ? s.reviewRequired : s.reviewNotRequired })}{" "}
                  <Link href="/dashboard/support" className="font-medium text-primary hover:underline">
                    {s.askSupport}
                  </Link>{" "}
                  {s.toChangeThem}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">{s.leaveHint}</p>
                <LeaveOrganizationButton orgName={org.name} t={s} />
              </div>
            </CardContent>
          </Card>

          <Card id="notifications" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>{s.notifications}</CardTitle>
              <CardDescription>{s.notificationsHint}</CardDescription>
            </CardHeader>
            <CardContent>
              <NotificationPrefsForm prefs={prefs} t={s} typeLabels={t.notificationTypes} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
