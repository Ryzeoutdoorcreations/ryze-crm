/**
 * Synced Meta spend for reports (review branch, David 2026-12-17). Same rules as Google's (src/lib/ad-spend.ts):
 *  - a month uses Meta's spend only when every day of it (to yesterday) was confirmed by Meta's own account total; else the typed box;
 *  - Meta spend belongs to the one lead source the Owner picked; until one is picked it isn't used in reports at all;
 *  - never both for the same month, so nothing is counted twice;
 *  - spend is exactly what Meta reports, per campaign per day. Meta gives no price per lead, so anything per lead
 *    worked out from it is an average (metaAverage in src/lib/meta-ads-core.ts) and is labelled that way.
 * Only the account the Owner picked is read; rows saved for an earlier pick are ignored.
 */
import "server-only";
import { db } from "./db";
import { getMetaConfig } from "./meta-ads";
import { META_PLATFORM, dayIn, metaFiguresStatus } from "./meta-ads-core";
import { ARIZONA } from "./google-ads-core";
import { gapMonths, monthCovered, type DayRange } from "./ad-spend-core";

const r2 = (v: number) => Math.round(v * 100) / 100;
const nextMonth = (m: string) => { const [y, mm] = m.split("-").map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`; };

export type MetaSynced = {
  accountId: string | null;
  /** The lead source the Owner said Meta spend belongs to. null = not picked: Meta spend is NOT used in reports at all. */
  leadSourceId: string | null;
  /** Covered months that include days Meta may still revise (within 28 days of the last pull). */
  settlingMonths: string[];
  synced: DayRange[];
  coveredMonths: Set<string>;
  /** Months after syncing began that still have a missing day: these use typed spend, and the report says so. */
  gapMonths: string[];
  /** month → Meta spend inside the report's days (covered months only). */
  spend: Map<string, number>;
  /** Campaign spend per covered month inside the report's days. */
  /** ambiguous = more than one Meta campaign (by id) has this name that month, so no deal can be tied to one of them. */
  campaigns: { month: string; name: string; spend: number; ambiguous?: boolean }[];
  /** The ad account's saved zone (null = none saved). Hourly (Arizona-day) data needs it confirmed by a Meta pull; older
   *  data on the account's own days is only used when the zone keeps Arizona time (metaFiguresStatus). */
  timeZone: string | null;
  /** Why Meta's figures can't be used for this report (zone missing / unconfirmed / invalid / not Arizona's clock); null = fine. */
  zoneProblem: string | null;
};

export async function metaSyncedSpend(months: string[], fromDay: string | null, toDay: string): Promise<MetaSynced> {
  const cfg = await getMetaConfig().catch(() => null);
  const empty: MetaSynced = { accountId: null, leadSourceId: null, settlingMonths: [], synced: [], coveredMonths: new Set(), gapMonths: [], spend: new Map(), campaigns: [], timeZone: cfg?.timeZone ?? null, zoneProblem: null };
  if (!cfg?.accountId) return empty;
  // Without the Owner's pick of a lead source, Meta spend isn't used anywhere (never matched to a source by name).
  const source = cfg.leadSourceId ? await db.leadSource.findUnique({ where: { id: cfg.leadSourceId }, select: { id: true } }) : null;
  if (!source) return { ...empty, accountId: cfg.accountId };
  // Data from the hourly pull is already on Arizona days. Older data (the ad account's own days) only counts when the
  // account keeps Arizona's clock for the whole report (same rule as Google's). Otherwise nothing from Meta is used (the
  // picked source keeps its typed spend) and the report says why.
  const zone = metaFiguresStatus(cfg, months);
  if (!zone.ok) return { ...empty, accountId: cfg.accountId, leadSourceId: source.id, zoneProblem: zone.reason };
  const tz = ARIZONA;
  const synced = cfg.synced ?? [];
  const today = dayIn(new Date(), tz);
  const covered = months.filter((m) => monthCovered(synced, m, today));
  // Meta keeps revising a day's numbers for about 28 days (its Insights best-practices page), so months holding days that
  // recent, as of the last pull, are flagged as "may still change".
  const lastDay = cfg.lastOkAt ? dayIn(new Date(cfg.lastOkAt), tz) : null;
  const settleFrom = lastDay ? new Date(Date.parse(`${lastDay}T00:00:00Z`) - 28 * 86_400_000).toISOString().slice(0, 10) : null;
  const base = { ...empty, accountId: cfg.accountId, leadSourceId: source.id, synced, gapMonths: gapMonths(months, synced, today) };
  if (!covered.length) return base;
  const start = `${covered[0]}-01`, endExcl = `${nextMonth(covered[covered.length - 1])}-01`;
  const days = await db.adSpendDay.findMany({ where: { platform: META_PLATFORM, accountId: cfg.accountId, date: { gte: start, lt: endExcl } }, select: { date: true, campaignId: true, campaignName: true, cost: true } });
  const coveredSet = new Set(covered);
  const inDays = (day: string) => (!fromDay || day >= fromDay) && day <= toDay;
  const spend = new Map<string, number>(), camp = new Map<string, number>(), campIds = new Map<string, Set<string>>();
  for (const d of days) {
    const month = d.date.slice(0, 7);
    if (!coveredSet.has(month) || !inDays(d.date)) continue;
    spend.set(month, r2((spend.get(month) ?? 0) + Number(d.cost)));
    const k = `${month}\u0000${d.campaignName}`;
    camp.set(k, r2((camp.get(k) ?? 0) + Number(d.cost)));
    campIds.set(k, (campIds.get(k) ?? new Set<string>()).add(d.campaignId));
  }
  // A covered month is one where Meta's own account total confirmed every day, so no rows there means Meta said $0.
  for (const m of covered) if (!spend.has(m)) spend.set(m, 0);
  const campaigns = [...camp].map(([k, v]) => { const [month, name] = k.split("\u0000"); return { month, name, spend: v, ...((campIds.get(k)?.size ?? 0) > 1 ? { ambiguous: true } : {}) }; });
  const settlingMonths = settleFrom ? covered.filter((m) => `${nextMonth(m)}-01` > settleFrom) : [];
  return { ...base, coveredMonths: coveredSet, spend, campaigns, settlingMonths };
}
