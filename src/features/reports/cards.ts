import { cache } from "react";
import { laravelData } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";

/** The cards of campaign pages and reports that platform staff can switch off (Admin → Settings). */
export const REPORT_CARDS = [
  ["recipients", "Recipients"],
  ["accepted", "Accepted"],
  ["delivered", "Delivered"],
  ["failed", "Failed"],
  ["pending", "Pending"],
  ["segments", "Segments"],
  ["cost", "Cost"],
] as const;

export type ReportCard = (typeof REPORT_CARDS)[number][0];
export type ReportCards = Record<ReportCard, boolean>;

/** Which cards to show. Cost also controls the cost columns; the API leaves the amounts out of reports. */
export const reportCards = cache(async (): Promise<ReportCards> => {
  if (!laravelEnabled("reports")) return Object.fromEntries(REPORT_CARDS.map(([k]) => [k, k !== "cost"])) as ReportCards;
  return (await laravelData<{ cards: ReportCards }>("public/report-display")).cards;
});
