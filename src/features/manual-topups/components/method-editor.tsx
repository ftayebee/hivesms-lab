"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/misc";
import { formatBDT } from "@/lib/format";
import { deleteMethodAction, reorderMethodsAction, saveMethodAction, uploadQrAction, type MethodForm } from "../actions";
import { METHOD_LABEL, type AdminPaymentMethod, type CatalogEntry, type CatalogField } from "../types";

const ACCOUNT_KEYS = ["accountNumber", "accountName", "accountType", "bankName", "branchName", "routingNumber"] as const;
type AccountKey = (typeof ACCOUNT_KEYS)[number];

function initialForm(method: AdminPaymentMethod | null): MethodForm {
  if (!method) return { type: "BKASH", displayName: "", requireProof: false, requireSenderNumber: true, active: true, sandbox: true, config: {}, currentPassword: "" };
  const config: Record<string, string> = {};
  for (const [k, v] of Object.entries(method.config ?? {})) config[k] = v ?? "";
  return {
    type: method.type, displayName: method.displayName, accountNumber: method.accountNumber ?? "", accountName: method.accountName ?? "", accountType: method.accountType ?? "",
    bankName: method.bankName ?? "", branchName: method.branchName ?? "", routingNumber: method.routingNumber ?? "", instructions: method.instructions ?? "",
    minAmount: method.minAmount ?? "", maxAmount: method.maxAmount ?? "", requireProof: method.requireProof, requireSenderNumber: method.requireSenderNumber, active: method.active,
    sandbox: method.sandbox ?? true, config, currentPassword: "",
  };
}

/** One catalog field: manual fields live on the form itself, gateway fields under `config`. */
function CatalogInput({ field, value, onChange, saved, error }: { field: CatalogField; value: string; onChange: (v: string) => void; saved: boolean; error?: string }) {
  const keep = field.secret && saved;
  const hint = [keep ? "Saved. Leave blank to keep the current value." : null, field.hint].filter(Boolean).join(" ") || undefined;
  const common = { value, maxLength: field.max, placeholder: keep ? "•••••••• (saved)" : (field.placeholder ?? undefined) };
  const wide = field.input === "textarea" || field.input === "secretTextarea";
  let control: React.ReactElement<Record<string, unknown>>;
  if (field.input === "select") {
    control = (
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)}>
        {!field.required && <option value="">—</option>}
        {field.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </NativeSelect>
    );
  } else if (wide) {
    control = <Textarea {...common} rows={4} className="font-mono text-xs" spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} />;
  } else if (field.input === "secret") {
    control = <PasswordInput {...common} className="font-mono" autoComplete="new-password" onChange={(e) => onChange(e.target.value)} />;
  } else {
    control = <Input {...common} className="font-mono" spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <Field label={field.label} required={field.required && !keep} optional={!field.required} error={error} hint={hint} className={wide ? "sm:col-span-2" : undefined}>
      {control}
    </Field>
  );
}

function MethodDialog({ method, catalog, open, onClose }: { method: AdminPaymentMethod | null; catalog: CatalogEntry[]; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState<MethodForm>(() => initialForm(method));
  const [qr, setQr] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof MethodForm>(k: K, v: MethodForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const entry = catalog.find((c) => c.type === f.type);
  const gateway = entry?.group === "gateway";
  // A saved gateway keeps its type (its secrets belong to that gateway); manual methods switch freely among manual types.
  const lockedType = method?.kind === "gateway";
  const choices = method ? catalog.filter((c) => c.group === (method.kind ?? "manual")) : catalog;
  const secretsSet = method && method.type === f.type ? method.secretsSet : {};

  const valueOf = (name: string) => (gateway ? (f.config?.[name] ?? "") : String(f[name as AccountKey] ?? ""));
  const setValue = (name: string, v: string) => (gateway ? setF((x) => ({ ...x, config: { ...x.config, [name]: v } })) : set(name as AccountKey, v));
  const missing = (entry?.fields ?? []).some((fd) => fd.required && !(fd.secret && secretsSet[fd.name]) && valueOf(fd.name).trim() === "");

  function changeType(type: string) {
    setErrors({});
    setF((x) => {
      const next: MethodForm = { ...x, type, config: {} };
      if (catalog.find((c) => c.type === type)?.group !== "manual") for (const k of ACCOUNT_KEYS) next[k] = "";
      else next.accountType = "";
      return next;
    });
  }

  function save() {
    start(async () => {
      const body: MethodForm = gateway ? { ...f, requireProof: false, requireSenderNumber: false } : { ...f, config: undefined, sandbox: undefined };
      if (gateway) for (const k of ACCOUNT_KEYS) body[k] = "";
      const r = await saveMethodAction(method?.id ?? null, body);
      if (!r.ok) {
        const fe: Record<string, string> = {};
        for (const [k, v] of Object.entries(r.fieldErrors ?? {})) fe[k] = v[0];
        setErrors(fe);
        return void toast.error(r.error);
      }
      if (!gateway && qr && r.data) {
        const fd = new FormData();
        fd.set("file", qr);
        fd.set("currentPassword", f.currentPassword);
        const q = await uploadQrAction(r.data.id, fd);
        if (!q.ok) toast.error(`Saved, but the QR image was refused: ${q.error}`);
      }
      toast.success(r.message ?? "Saved.");
      onClose();
      router.refresh();
    });
  }

  const group = (g: "manual" | "gateway", label: string) => {
    const items = choices.filter((c) => c.group === g);
    return items.length ? (
      <optgroup label={label}>
        {items.map((c) => (
          <option key={c.type} value={c.type}>
            {c.label}
          </option>
        ))}
      </optgroup>
    ) : null;
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{method ? `Edit ${method.displayName}` : "Add payment method"}</DialogTitle>
        </DialogHeader>
        <DialogBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" required hint={lockedType ? "A gateway's type can't change. Add a new method instead." : undefined}>
            <NativeSelect value={f.type} onChange={(e) => changeType(e.target.value)} disabled={lockedType}>
              {group("manual", "Pay manually (receiving accounts)")}
              {group("gateway", "Online payment gateways")}
            </NativeSelect>
          </Field>
          <Field label="Display name" required error={errors.displayName} hint="Shown to customers.">
            <Input value={f.displayName} onChange={(e) => set("displayName", e.target.value)} maxLength={120} placeholder={entry ? `e.g. ${entry.label}` : undefined} />
          </Field>
          {entry && (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {entry.description}{" "}
              {entry.docsUrl && (
                <a href={entry.docsUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 text-primary underline-offset-2 hover:underline">
                  Developer docs <ExternalLink className="size-3" aria-hidden />
                </a>
              )}
            </p>
          )}
          {gateway && entry?.setup && (
            <Alert tone="info" title="Set up in the gateway's merchant panel" className="sm:col-span-2">
              <p className="whitespace-pre-line break-words text-xs">{entry.setup}</p>
            </Alert>
          )}
          {(entry?.fields ?? []).map((fd) => (
            <CatalogInput key={`${f.type}-${fd.name}`} field={fd} value={valueOf(fd.name)} onChange={(v) => setValue(fd.name, v)} saved={!!secretsSet[fd.name]} error={errors[gateway ? `config.${fd.name}` : fd.name]} />
          ))}
          {gateway && entry?.sandbox && (
            <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-0.5" checked={f.sandbox ?? true} onChange={(e) => set("sandbox", e.target.checked)} />
              <span>
                <span className="font-medium">Test mode (sandbox)</span>
                <span className="block text-xs text-muted-foreground">Uses the gateway&apos;s sandbox with sandbox credentials. No real money moves. Turn off only with live credentials.</span>
              </span>
            </label>
          )}
          <Field label="Minimum top-up (BDT)" optional error={errors.minAmount}>
            <Input type="number" min={1} value={f.minAmount} onChange={(e) => set("minAmount", e.target.value)} />
          </Field>
          <Field label="Maximum top-up (BDT)" optional error={errors.maxAmount}>
            <Input type="number" min={1} value={f.maxAmount} onChange={(e) => set("maxAmount", e.target.value)} />
          </Field>
          <Field label={gateway ? "Note shown at checkout" : "Instructions for customers"} optional className="sm:col-span-2">
            <Textarea rows={3} value={f.instructions} onChange={(e) => set("instructions", e.target.value)} maxLength={2000} />
          </Field>
          {!gateway && (
            <Field label="QR code / instruction image" optional hint="PNG or JPG, up to 5 MB." className="sm:col-span-2">
              <Input type="file" accept="image/png,image/jpeg" onChange={(e) => setQr(e.target.files?.[0] ?? null)} />
            </Field>
          )}
          <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
            {(
              gateway
                ? ([["active", "Active (offered at checkout)"]] as const)
                : ([
                    ["requireProof", "Require payment proof"],
                    ["requireSenderNumber", "Require sender number"],
                    ["active", "Active (shown to customers)"],
                  ] as const)
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
              </label>
            ))}
          </div>
          <Field
            label="Your current password"
            required
            error={errors.currentPassword}
            hint={gateway ? "Gateway credentials control where customers' money goes: every change needs your password and is audited (secret values are never logged or shown again)." : "Receiving details redirect customers' money: every change needs your password and is audited."}
            className="sm:col-span-2"
          >
            <PasswordInput value={f.currentPassword} onChange={(e) => set("currentPassword", e.target.value)} autoComplete="current-password" />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} loading={pending} disabled={!entry || !f.currentPassword || !f.displayName || missing}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One line summary of a method's details (never secrets). */
function details(m: AdminPaymentMethod, catalog: CatalogEntry[]): string {
  const parts: string[] = [];
  if (m.kind === "gateway") {
    const fields = catalog.find((c) => c.type === m.type)?.fields ?? [];
    const id = fields.find((fd) => !fd.secret && fd.input === "text" && m.config?.[fd.name]);
    if (id) parts.push(`${id.label}: ${m.config?.[id.name]}`);
    const missing = fields.filter((fd) => fd.secret && fd.required && !m.secretsSet[fd.name]).map((fd) => fd.label);
    if (missing.length) parts.push(`missing ${missing.join(", ")}`);
  } else {
    if (m.accountNumber) parts.push(m.accountNumber);
    if (m.accountName) parts.push(m.accountName);
    if (m.bankName) parts.push(m.bankName);
  }
  if (m.minAmount || m.maxAmount) parts.push(`${m.minAmount ? formatBDT(m.minAmount) : "—"}–${m.maxAmount ? formatBDT(m.maxAmount) : "—"}`);
  return parts.join(" · ");
}

export function PaymentMethodsManager({ methods, catalog }: { methods: AdminPaymentMethod[]; catalog: CatalogEntry[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminPaymentMethod | null | "new">(null);
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState<AdminPaymentMethod | null>(null);
  const [pw, setPw] = useState("");

  function move(i: number, d: -1 | 1) {
    const ids = methods.map((m) => m.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    start(async () => {
      const r = await reorderMethodsAction(ids);
      if (r.ok) router.refresh();
      else toast.error(r.error);
    });
  }

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing("new")}>
        <Plus /> Add payment method
      </Button>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {methods.map((m, i) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="flex flex-col">
              <button type="button" aria-label="Move up" disabled={i === 0 || pending} onClick={() => move(i, -1)} className="text-muted-foreground disabled:opacity-30">
                <ArrowUp className="size-3.5" />
              </button>
              <button type="button" aria-label="Move down" disabled={i === methods.length - 1 || pending} onClick={() => move(i, 1)} className="text-muted-foreground disabled:opacity-30">
                <ArrowDown className="size-3.5" />
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {m.displayName} <Badge tone={m.kind === "gateway" ? "accent" : "neutral"}>{METHOD_LABEL[m.type] ?? m.type}</Badge>{" "}
                {m.kind === "gateway" && (m.sandbox ? <Badge tone="warning">Test mode</Badge> : <Badge tone="success">Live</Badge>)} {!m.active && <Badge tone="warning">inactive</Badge>}{" "}
                {m.hasQr && <Badge tone="primary">QR</Badge>}
              </p>
              <p className="font-mono text-xs text-muted-foreground">{details(m, catalog)}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
              <Pencil /> Edit
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(m)}>
              Remove
            </Button>
          </li>
        ))}
        {!methods.length && <li className="px-4 py-8 text-center text-sm text-muted-foreground">No payment methods yet.</li>}
      </ul>
      {editing !== null && <MethodDialog key={editing === "new" ? "new" : editing.id} method={editing === "new" ? null : editing} catalog={catalog} open onClose={() => setEditing(null)} />}
      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Remove {deleting?.displayName}?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="mb-3 text-sm text-muted-foreground">Customers stop seeing it. Existing requests and payments keep their history.</p>
            <Field label="Your current password" required>
              <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={pending}
              disabled={!pw}
              onClick={() =>
                start(async () => {
                  const r = await deleteMethodAction(deleting!.id, pw);
                  setPw("");
                  if (r.ok) {
                    toast.success("Removed.");
                    setDeleting(null);
                    router.refresh();
                  } else toast.error(r.error);
                })
              }
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
