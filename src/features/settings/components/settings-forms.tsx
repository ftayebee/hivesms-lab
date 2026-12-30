"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Switch } from "@/components/ui/menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormStatus, fieldError, prevValue } from "@/components/shared/form-status";
import { runWithToast, useActionFeedback } from "@/hooks/use-action-feedback";
import { changePasswordAction } from "@/features/auth/actions";
import { en } from "@/i18n/messages/en";
import { fmt } from "@/i18n";
import { leaveOrganizationAction, revokeSessionAction, saveNotificationPrefsAction, updateOrganizationAction, updateProfileAction } from "../actions";

type SettingsText = typeof en.settings;

export function ProfileForm({ user, phoneVerification = false, t = en.settings }: { user: { name: string; email: string; phone: string | null; locale: string }; phoneVerification?: boolean; t?: SettingsText }) {
  const [state, action, pending] = useActionState(updateProfileAction, null);
  useActionFeedback(state);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2">
        <FormStatus state={state && !state.ok ? state : null} />
      </div>
      <Field label={t.fullName} required error={fieldError(state, "name")}>
        <Input name="name" defaultValue={prevValue(state, "name") ?? user.name} autoComplete="name" />
      </Field>
      <Field label={t.email} hint={t.emailHint}>
        <Input value={user.email} readOnly disabled />
      </Field>
      <Field label={t.mobile} optional={t.optional} hint={phoneVerification ? t.mobileHint : undefined} error={fieldError(state, "phone")}>
        <Input name="phone" type="tel" inputMode="tel" defaultValue={prevValue(state, "phone") ?? user.phone ?? ""} autoComplete="tel" />
      </Field>
      <Field label={t.language}>
        <NativeSelect name="locale" defaultValue={prevValue(state, "locale") ?? user.locale}>
          <option value="en">English</option>
          <option value="bn">বাংলা (Bangla)</option>
        </NativeSelect>
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          {t.saveProfile}
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm({ t = en.settings }: { t?: SettingsText }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(changePasswordAction, null);
  useActionFeedback(state, () => ref.current?.reset());
  return (
    <form ref={ref} action={action} className="grid max-w-md gap-4" noValidate>
      <FormStatus state={state && !state.ok ? state : null} />
      <Field label={t.currentPassword} required error={fieldError(state, "currentPassword")}>
        <PasswordInput name="currentPassword" autoComplete="current-password" />
      </Field>
      <Field label={t.newPassword} required hint={t.passwordHint} error={fieldError(state, "password")}>
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field label={t.confirmNewPassword} required error={fieldError(state, "confirmPassword")}>
        <PasswordInput name="confirmPassword" autoComplete="new-password" />
      </Field>
      <div>
        <Button type="submit" loading={pending}>
          {t.changePassword}
        </Button>
      </div>
    </form>
  );
}

export function SessionsList({ sessions, currentId, t = en.settings }: { sessions: { id: string; ipAddress: string | null; userAgent: string | null; lastSeenLabel: string }[]; currentId: string; t?: SettingsText }) {
  const [pending, start] = useTransition();
  const describe = (ua: string | null) => {
    if (!ua) return t.unknownDevice;
    const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
    return os ? fmt(t.browserOn, { browser, os }) : browser;
  };
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <Monitor className="size-4 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {describe(s.userAgent)} {s.id === currentId && <span className="ml-1 text-xs font-normal text-success">{t.thisDevice}</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {s.ipAddress ?? t.unknownIp} · {fmt(t.active, { when: s.lastSeenLabel })}
            </p>
          </div>
          {s.id !== currentId && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await runWithToast(() => revokeSessionAction(s.id))))}>
              {t.signOut}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function OrganizationForm({ org, disabled, t = en.settings }: { org: { name: string; industry: string | null; website: string | null; address: string | null; billingEmail: string | null; taxId: string | null }; disabled: boolean; t?: SettingsText }) {
  const [state, action, pending] = useActionState(updateOrganizationAction, null);
  useActionFeedback(state);
  const v = (k: keyof typeof org) => prevValue(state, k) ?? org[k] ?? "";
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2">
        <FormStatus state={state && !state.ok ? state : null} />
      </div>
      <fieldset disabled={disabled} className="contents">
        <Field label={t.orgName} required error={fieldError(state, "name")}>
          <Input name="name" defaultValue={v("name")} />
        </Field>
        <Field label={t.industry} optional={t.optional}>
          <Input name="industry" defaultValue={v("industry")} />
        </Field>
        <Field label={t.website} optional={t.optional} error={fieldError(state, "website")}>
          <Input name="website" type="url" defaultValue={v("website")} placeholder="https://" />
        </Field>
        <Field label={t.billingEmail} optional={t.optional} hint={t.billingEmailHint} error={fieldError(state, "billingEmail")}>
          <Input name="billingEmail" type="email" defaultValue={v("billingEmail")} />
        </Field>
        <Field label={t.billingAddress} optional={t.optional} className="sm:col-span-2">
          <Textarea name="address" rows={2} defaultValue={v("address")} />
        </Field>
        <Field label={t.taxId} optional={t.optional} hint={t.taxIdHint}>
          <Input name="taxId" defaultValue={v("taxId")} />
        </Field>
      </fieldset>
      {!disabled && (
        <div className="sm:col-span-2">
          <Button type="submit" loading={pending}>
            {t.saveOrganization}
          </Button>
        </div>
      )}
    </form>
  );
}

export function NotificationPrefsForm({ prefs, t = en.settings, typeLabels = {} }: { prefs: { type: string; label: string; inApp: boolean; email: boolean }[]; t?: SettingsText; typeLabels?: Record<string, string> }) {
  const [state, setState] = useState(prefs);
  const [pending, start] = useTransition();
  const set = (type: string, key: "inApp" | "email", value: boolean) => setState((s) => s.map((p) => (p.type === type ? { ...p, [key]: value } : p)));
  return (
    <div>
      <table className="w-full text-sm">
        <caption className="sr-only">{t.notifications}</caption>
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="py-2 text-left font-medium">{t.notification}</th>
            <th scope="col" className="w-20 py-2 text-center font-medium">{t.inApp}</th>
            <th scope="col" className="w-20 py-2 text-center font-medium">{t.byEmail}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {state.map((p) => (
            <tr key={p.type}>
              <th scope="row" className="py-2.5 text-left font-normal">
                {typeLabels[p.type] ?? p.label}
              </th>
              <td className="text-center">
                <Switch checked={p.inApp} onCheckedChange={(v) => set(p.type, "inApp", v)} aria-label={`${p.label} in app`} />
              </td>
              <td className="text-center">
                <Switch checked={p.email} onCheckedChange={(v) => set(p.type, "email", v)} aria-label={`${p.label} by email`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button className="mt-4" loading={pending} onClick={() => start(async () => void (await runWithToast(() => saveNotificationPrefsAction(state))))}>
        {t.savePreferences}
      </Button>
    </div>
  );
}

export function LeaveOrganizationButton({ orgName, t = en.settings }: { orgName: string; t?: SettingsText }) {
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary" className="text-destructive">{t.leaveOrganization}</Button>}
      destructive
      title={fmt(t.leaveTitle, { org: orgName })}
      description={t.leaveBody}
      confirmLabel={t.leave}
      confirmText="LEAVE"
      onConfirm={() => runWithToast(() => leaveOrganizationAction())}
    />
  );
}
