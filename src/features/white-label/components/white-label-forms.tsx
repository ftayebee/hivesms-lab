"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useActionFeedback, runWithToast } from "@/hooks/use-action-feedback";
import { formatBDT } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  adjustCustomerBalanceAction,
  applyWhiteLabelAction,
  cancelWhiteLabelAction,
  reactivateWhiteLabelAction,
  saveBrandingAction,
  savePricingAction,
  shareSenderIdsAction,
} from "../actions";
import type { DomainOption, Quote, ShareableSenderId, WhiteLabel } from "../types";

type Err = Record<string, string[]> | undefined;
const err = (e: Err, k: string) => e?.[k];

/** Brand name, colour, logo and the contacts shown to the reseller's customers. */
function BrandFields({ wl, errors }: { wl?: WhiteLabel | null; errors: Err }) {
  const [color, setColor] = useState(wl?.primaryColor ?? "#0050f8");
  return (
    <>
      <Field label="Brand name" required hint="Shown in the header, page titles and sign-in pages on your domain." error={err(errors, "brandName")}>
        <Input name="brandName" defaultValue={wl?.brandName ?? ""} maxLength={80} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Logo" optional hint="PNG or JPG, up to 5 MB. Wide logos look best." error={err(errors, "logo")}>
          <Input name="logo" type="file" accept="image/png,image/jpeg" />
        </Field>
        <Field label="Brand colour" optional hint="Buttons and links use this colour." error={err(errors, "primaryColor")}>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Pick brand colour" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded-md border border-input bg-card p-1" />
            <Input name="primaryColor" value={color} onChange={(e) => setColor(e.target.value)} pattern="#[0-9a-fA-F]{6}" className="font-mono" />
          </div>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Support email" optional error={err(errors, "supportEmail")}>
          <Input name="supportEmail" type="email" defaultValue={wl?.supportEmail ?? ""} />
        </Field>
        <Field label="Support phone" optional error={err(errors, "supportPhone")}>
          <Input name="supportPhone" defaultValue={wl?.supportPhone ?? ""} />
        </Field>
      </div>
      <Field
        label="How your customers pay you"
        optional
        hint="Shown on your customers' Wallet page. They pay you directly; you then add balance to their account."
        error={err(errors, "paymentInstructions")}
      >
        <Textarea name="paymentInstructions" rows={3} defaultValue={wl?.paymentInstructions ?? ""} placeholder="bKash merchant 01XXXXXXXXX. Send the transaction ID to billing@yourcompany.com." />
      </Field>
    </>
  );
}

function CostSummary({ quote }: { quote: Quote }) {
  const rows: Array<[string, string, string?]> = [
    ["Setup (one-time)", quote.setupFee],
    ...(Number(quote.domainFee) > 0 ? ([["Domain purchase and setup (first year)", quote.domainFee]] as Array<[string, string]>) : []),
    ["First month", quote.monthlyFee],
  ];
  return (
    <div className="rounded-lg border border-border bg-surface/60 p-4">
      <p className="text-sm font-medium">What we charge</p>
      <dl className="mt-3 space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{formatBDT(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
          <dt>Due on approval</dt>
          <dd className="tabular-nums">{formatBDT(quote.dueOnApproval)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Then {formatBDT(quote.monthlyFee)} per month, taken from your wallet. Nothing is charged until we approve your request; keep at least{" "}
        {formatBDT(quote.dueOnApproval)} in your wallet so approval can go through. Each SMS your customers send is also charged to your wallet at your own SMS price.
      </p>
    </div>
  );
}

export function ApplyForm({ quotes, wholesale, previous }: { quotes: Record<DomainOption, Quote>; wholesale: { maskingRate: string; nonMaskingRate: string }; previous?: WhiteLabel | null }) {
  const [state, action, pending] = useActionState(applyWhiteLabelAction, null);
  const [option, setOption] = useState<DomainOption>(previous?.domainOption ?? "OWNED");
  const router = useRouter();
  useActionFeedback(state, () => router.refresh());
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={action} className="grid gap-5">
      {state && !state.ok && !errors && <Alert tone="danger">{state.error}</Alert>}
      {previous && (
        <Alert tone="info" title="Filled in from your earlier request">
          Check every field before you submit: the brand, logo, support contacts, domain and prices below are what we will review. Clear any field you no longer want.
        </Alert>
      )}
      <BrandFields wl={previous} errors={errors} />

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">
          Domain<span className="ml-0.5 text-destructive">*</span>
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["OWNED", "I already own a domain", "You point it at us; we connect it and issue the SSL certificate."],
              ["PURCHASE", "Buy a domain for me", "We register the domain you choose and set it up for you."],
            ] as const
          ).map(([value, title, body]) => (
            <label key={value} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm transition-colors", option === value ? "border-primary bg-primary-soft/50" : "border-border hover:bg-muted")}>
              <input type="radio" name="domainOption" value={value} checked={option === value} onChange={() => setOption(value)} className="mt-0.5 accent-[var(--primary)]" />
              <span>
                <span className="block font-medium">{title}</span>
                <span className="text-muted-foreground">{body}</span>
              </span>
            </label>
          ))}
        </div>
        <Field
          label={option === "OWNED" ? "Your domain" : "Domain you want"}
          required
          hint={option === "OWNED" ? "A domain or subdomain you control, e.g. sms.yourcompany.com." : "We check availability before buying, and contact you if it is taken."}
          error={err(errors, "domain")}
        >
          <Input name="domain" defaultValue={previous?.domain ?? ""} placeholder="sms.yourcompany.com" required />
        </Field>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your masking price per SMS (BDT)" required hint={`Your cost: BDT ${wholesale.maskingRate}`} error={err(errors, "customerMaskingRate")}>
          <Input name="customerMaskingRate" type="number" step="0.0001" min={wholesale.maskingRate} defaultValue={previous?.customerMaskingRate ?? wholesale.maskingRate} required />
        </Field>
        <Field label="Your non-masking price per SMS (BDT)" required hint={`Your cost: BDT ${wholesale.nonMaskingRate}`} error={err(errors, "customerNonMaskingRate")}>
          <Input name="customerNonMaskingRate" type="number" step="0.0001" min={wholesale.nonMaskingRate} defaultValue={previous?.customerNonMaskingRate ?? wholesale.nonMaskingRate} required />
        </Field>
      </div>

      <Field label="Anything we should know" optional error={err(errors, "note")}>
        <Textarea name="note" rows={2} maxLength={1000} />
      </Field>

      <CostSummary quote={quotes[option]} />

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Submitting…" : "Submit for verification"}
        </Button>
      </div>
    </form>
  );
}

export function BrandingForm({ wl }: { wl: WhiteLabel }) {
  const [state, action, pending] = useActionState(saveBrandingAction, null);
  const router = useRouter();
  useActionFeedback(state, () => router.refresh());
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form action={action} className="grid gap-5">
      {state && !state.ok && !errors && <Alert tone="danger">{state.error}</Alert>}
      <BrandFields wl={wl} errors={errors} />
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save branding"}
        </Button>
      </div>
    </form>
  );
}

export function PricingForm({ wl, wholesale }: { wl: WhiteLabel; wholesale: { maskingRate: string; nonMaskingRate: string } }) {
  const [state, action, pending] = useActionState(savePricingAction, null);
  const router = useRouter();
  useActionFeedback(state, () => router.refresh());
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const [masking, setMasking] = useState(wl.customerMaskingRate);
  const [nonMasking, setNonMasking] = useState(wl.customerNonMaskingRate);
  const margin = (price: string, cost: string) => {
    const m = Number(price) - Number(cost);
    return Number.isFinite(m) ? `Your margin: BDT ${m.toFixed(4)} per SMS` : "";
  };
  return (
    <form action={action} className="grid gap-4">
      {state && !state.ok && !errors && <Alert tone="danger">{state.error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Masking price per SMS (BDT)" hint={`Cost BDT ${wholesale.maskingRate} · ${margin(masking, wholesale.maskingRate)}`} error={err(errors, "customerMaskingRate")}>
          <Input name="customerMaskingRate" type="number" step="0.0001" min={wholesale.maskingRate} value={masking} onChange={(e) => setMasking(e.target.value)} required />
        </Field>
        <Field label="Non-masking price per SMS (BDT)" hint={`Cost BDT ${wholesale.nonMaskingRate} · ${margin(nonMasking, wholesale.nonMaskingRate)}`} error={err(errors, "customerNonMaskingRate")}>
          <Input name="customerNonMaskingRate" type="number" step="0.0001" min={wholesale.nonMaskingRate} value={nonMasking} onChange={(e) => setNonMasking(e.target.value)} required />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save prices"}
        </Button>
      </div>
    </form>
  );
}

export function CancelRequestButton() {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary">Cancel request</Button>}
      title="Cancel your white-label request?"
      description="Nothing has been charged. You can apply again later."
      confirmLabel="Cancel request"
      destructive
      onConfirm={async () => (await runWithToast(cancelWhiteLabelAction)) && router.refresh()}
    />
  );
}

export function ReactivateButton({ fee }: { fee: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button disabled={pending} onClick={() => start(async () => void ((await runWithToast(reactivateWhiteLabelAction)) && router.refresh()))}>
      {pending ? "Reactivating…" : `Pay ${formatBDT(fee)} and reactivate`}
    </Button>
  );
}

export function AdjustBalanceDialog({ customer }: { customer: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          Balance
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust balance: {customer.name}</DialogTitle>
          <DialogDescription>Add balance after your customer pays you, or take back balance you added by mistake.</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <div className="flex gap-2" role="radiogroup" aria-label="Direction">
            {(["CREDIT", "DEBIT"] as const).map((d) => (
              <Button key={d} type="button" size="sm" variant={direction === d ? "primary" : "secondary"} role="radio" aria-checked={direction === d} onClick={() => setDirection(d)}>
                {d === "CREDIT" ? "Add balance" : "Deduct balance"}
              </Button>
            ))}
          </div>
          <Field label="Amount (BDT)" required>
            <Input type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Note" optional hint="Visible in your customer's transactions.">
            <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="bKash TrxID 9A1B2C3D" />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
            Close
          </Button>
          <Button
            disabled={pending || !(Number(amount) >= 1)}
            onClick={() =>
              start(async () => {
                if (await runWithToast(() => adjustCustomerBalanceAction(customer.id, direction, amount, note))) {
                  setOpen(false);
                  setAmount("");
                  setNote("");
                  router.refresh();
                }
              })
            }
          >
            {pending ? "Saving…" : direction === "CREDIT" ? "Add balance" : "Deduct balance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Pick which of the reseller's approved sender IDs one customer may use (any number). */
export function ShareSenderIdsDialog({ customer, senderIds }: { customer: { id: string; name: string; sharedSenderIds: string[] }; senderIds: ShareableSenderId[] }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(customer.sharedSenderIds);
  const [pending, start] = useTransition();
  const router = useRouter();
  const changed = selected.length !== customer.sharedSenderIds.length || selected.some((s) => !customer.sharedSenderIds.includes(s));
  const toggle = (id: string, on: boolean) => setSelected((cur) => (on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id)));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        if (o) setSelected(customer.sharedSenderIds);
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          Sender IDs{customer.sharedSenderIds.length ? ` (${customer.sharedSenderIds.length})` : ""}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sender IDs: {customer.name}</DialogTitle>
          <DialogDescription>Tick the sender IDs this customer may send from. Without any, they send from the shared number. Removing one stops it for new messages.</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-2">
          {senderIds.length === 0 ? (
            <p className="text-sm text-muted-foreground">You have no approved sender IDs yet. Request one on the Sender IDs page, or ask us to assign one.</p>
          ) : (
            senderIds.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted/50">
                <Checkbox checked={selected.includes(s.id)} onCheckedChange={(v) => toggle(s.id, v === true)} aria-label={`Share ${s.value}`} />
                <span className="font-medium tabular-nums">{s.value}</span>
                <span className="ml-auto text-xs text-muted-foreground">{s.type === "MASKING" ? "Masking" : "Non-masking"}</span>
              </label>
            ))
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
            Close
          </Button>
          <Button
            disabled={pending || !changed}
            onClick={() =>
              start(async () => {
                if (await runWithToast(() => shareSenderIdsAction(customer.id, selected))) {
                  setOpen(false);
                  router.refresh();
                }
              })
            }
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
