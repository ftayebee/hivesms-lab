"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { runWithToast, useActionFeedback } from "@/hooks/use-action-feedback";
import { reviewWhiteLabelAction, saveWhiteLabelFeesAction } from "../actions";
import type { WhiteLabelStatus } from "../types";

/** Staff decisions on one white label. Approval charges the reseller's wallet (Laravel, all or nothing). */
export function WhiteLabelReview({ id, status, canApprove, dueOnApproval }: { id: string; status: WhiteLabelStatus; canApprove: boolean; dueOnApproval: string }) {
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const run = (decision: "approve" | "reject" | "suspend" | "restore") =>
    start(async () => {
      if (await runWithToast(() => reviewWhiteLabelAction(id, decision, note.trim()))) {
        setNote("");
        router.refresh();
      }
    });

  if (status === "REJECTED" || status === "CANCELLED") return <p className="text-sm text-muted-foreground">No action needed.</p>;

  return (
    <div className="grid gap-4">
      {status !== "SUSPENDED" && (
        <Field label={status === "PENDING" ? "Note to the customer" : "Reason"} hint={status === "PENDING" ? "Required to reject; optional when approving." : "Required. The customer sees it."}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
      )}
      {status === "PENDING" && (
        <>
          {canApprove && (
            <Alert tone="warning">
              Approving takes {dueOnApproval} from the customer&apos;s wallet and puts the brand live on its domain. Check the domain points at us (or has been bought) first.
            </Alert>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={busy || note.trim().length < 3} onClick={() => run("reject")}>
              Reject
            </Button>
            {canApprove && (
              <Button disabled={busy} onClick={() => run("approve")}>
                Approve and charge
              </Button>
            )}
          </div>
        </>
      )}
      {status === "APPROVED" && (
        <div className="flex justify-end">
          <Button variant="destructive" disabled={busy || note.trim().length < 3} onClick={() => run("suspend")}>
            Suspend
          </Button>
        </div>
      )}
      {status === "SUSPENDED" && (
        <div className="flex justify-end">
          <Button disabled={busy} onClick={() => run("restore")}>
            Restore
          </Button>
        </div>
      )}
    </div>
  );
}

export function WhiteLabelFeesForm({ fees, canEdit }: { fees: { setupFee: string; monthlyFee: string; domainFee: string }; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveWhiteLabelFeesAction, null);
  const router = useRouter();
  useActionFeedback(state, () => router.refresh());
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-4 sm:items-end">
      {state && !state.ok && <Alert tone="danger" className="sm:col-span-4">{state.error}</Alert>}
      <Field label="Setup fee (BDT)">
        <Input name="setupFee" type="number" min="0" step="0.01" defaultValue={fees.setupFee} disabled={!canEdit} required />
      </Field>
      <Field label="Monthly fee (BDT)">
        <Input name="monthlyFee" type="number" min="0" step="0.01" defaultValue={fees.monthlyFee} disabled={!canEdit} required />
      </Field>
      <Field label="Domain purchase (BDT)">
        <Input name="domainFee" type="number" min="0" step="0.01" defaultValue={fees.domainFee} disabled={!canEdit} required />
      </Field>
      {canEdit && (
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save fees"}
        </Button>
      )}
    </form>
  );
}
