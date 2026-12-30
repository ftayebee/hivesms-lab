import { Badge } from "@/components/ui/badge";

/** Masking and non-masking message counts side by side. A null count shows as a dash. */
export function SmsQuantity({ masking, nonMasking, labels = { masking: "Masking", nonMasking: "Non-Mask" } }: { masking: string | null; nonMasking: string | null; labels?: { masking: string; nonMasking: string } }) {
  return (
    <dl className="grid grid-cols-2 divide-x divide-border rounded-xl border border-border text-center">
      <div className="p-3">
        <dt>
          <Badge tone="danger" className="ring-1 ring-inset ring-current/25">{labels.masking}</Badge>
        </dt>
        <dd className="mt-2 text-xl font-semibold tabular">{masking ?? "-"}</dd>
      </div>
      <div className="p-3">
        <dt>
          <Badge tone="primary" className="ring-1 ring-inset ring-current/25">{labels.nonMasking}</Badge>
        </dt>
        <dd className="mt-2 text-xl font-semibold tabular">{nonMasking ?? "-"}</dd>
      </div>
    </dl>
  );
}
