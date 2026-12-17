/**
 * Synced ad spend in reports (David 2026-12-16, plan "Accurate cost per lead from Meta and Google"): the rules, with no
 * database, so they can be tested on their own (tests/ad-spend.test.ts). Loading is in src/lib/ad-spend.ts.
 *
 * - A month uses the synced Google spend for a source once RyzeOS has synced that whole month (from its first day);
 *   until then it uses what the office typed. Never both, so nothing is counted twice.
 * - LSA cost is always an AVERAGE: Google doesn't give the price of each LSA lead (only whether it was charged and
 *   whether it was credited back). Average = LSA spend in the month ÷ leads Google charged that month.
 * - Spend totals are Google's own number (metrics.cost_micros) and are never reduced by credits. Google's docs don't say
 *   whether that number already takes out credited leads (David asked 2026-12-17 to check; checked, not documented), so
 *   credits are shown apart as an ESTIMATE (credited leads × the month's average), never subtracted from spend.
 */

const r2 = (v: number) => Math.round(v * 100) / 100;

/** "2026-12" is covered when synced data starts on or before "2026-12-01". */
export const monthCovered = (coveredFrom: string | null | undefined, month: string) => !!coveredFrom && coveredFrom <= `${month}-01`;

export type LsaMonth = { cost: number; charged: number; credited: number; avg: number | null; estCredits: number };

/**
 * One month of LSA: Google's spend for it and the LSA leads it charged / credited (by the day the lead came in).
 * avg = cost ÷ charged. estCredits = credited × avg, an estimate for display only: it is never taken off cost.
 */
export function lsaMonth(cost: number, leads: { charged: boolean; creditState: string | null }[]): LsaMonth {
  const charged = leads.filter((l) => l.charged).length;
  const credited = leads.filter((l) => l.charged && l.creditState === "CREDITED").length;
  const avg = charged ? r2(cost / charged) : null;
  const estCredits = avg !== null ? r2(Math.min(cost, credited * avg)) : 0;
  return { cost: r2(cost), charged, credited, avg, estCredits };
}

export type CostBasis = "lsa_avg" | "lsa_credited" | "lsa_not_charged" | "campaign_avg" | "source_avg" | "none";
export const BASIS_LABEL: Record<CostBasis, string> = {
  lsa_avg: "LSA average for the month",
  lsa_credited: "Credited back by Google",
  lsa_not_charged: "Google didn't charge",
  campaign_avg: "Campaign average for the month",
  source_avg: "Source average for the period",
  none: "No spend recorded",
};

/**
 * What one lead cost, and how that was worked out. Order:
 *  1. An LSA lead found in Google's records: $0 if not charged or credited back, else the month's LSA average.
 *  2. A lead whose campaign matches a synced campaign: that campaign's spend that month ÷ its RyzeOS leads that month.
 *  3. Otherwise the source's spend for the period ÷ its RyzeOS leads (what Lead sources shows as "Per lead").
 */
export function leadCost(o: {
  lsa?: { charged: boolean; creditState: string | null } | null;
  lsaAvg?: number | null;
  campaign?: { spend: number; leads: number } | null;
  sourceAvg?: number | null;
}): { cost: number | null; basis: CostBasis } {
  if (o.lsa) {
    if (!o.lsa.charged) return { cost: 0, basis: "lsa_not_charged" };
    if (o.lsa.creditState === "CREDITED") return { cost: 0, basis: "lsa_credited" };
    if (o.lsaAvg !== null && o.lsaAvg !== undefined) return { cost: o.lsaAvg, basis: "lsa_avg" };
  }
  if (o.campaign && o.campaign.leads > 0 && o.campaign.spend > 0) return { cost: r2(o.campaign.spend / o.campaign.leads), basis: "campaign_avg" };
  if (o.sourceAvg !== null && o.sourceAvg !== undefined) return { cost: r2(o.sourceAvg), basis: "source_avg" };
  return { cost: null, basis: "none" };
}

/** Campaign names are matched loosely: case, spaces and punctuation don't matter. */
export const campaignKey = (v: string | null | undefined) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A lead's campaign text can hold "campaign / ad set / ad"; it matches a synced campaign when either key equals or starts with the other. */
export function campaignMatches(leadCampaign: string | null | undefined, syncedName: string) {
  const a = campaignKey(leadCampaign), b = campaignKey(syncedName);
  return !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));
}
