/**
 * Synced Google Ads / LSA spend for reports (David 2026-12-16): loads what the nightly Google Ads pull saved (AdSpendDay,
 * LsaLead) for the months a report covers. The rules themselves are in src/lib/ad-spend-core.ts.
 */
import "server-only";
import { db } from "./db";
import { getAdsConfig, getAdsLastRun } from "./google-ads";
import { LSA_SOURCE } from "./google-ads-core";
import { lsaMonth, monthCovered, type LsaMonth } from "./ad-spend-core";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Day (YYYY-MM-DD) in a time zone. */
const dayIn = (d: Date, tz: string) => {
  try { return d.toLocaleDateString("en-CA", { timeZone: tz }); } catch { return d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }); }
};
const nextMonth = (m: string) => { const [y, mm] = m.split("-").map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`; };

export type SyncedSpend = {
  /** Google Ads account the numbers come from; null = not connected / nothing synced. */
  accountId: string | null;
  coveredFrom: string | null;
  /** Months in the report that use synced spend (instead of the typed box). */
  coveredMonths: Set<string>;
  /** sourceName ("Google LSA" / "Google Ads") → month → Google's spend inside the report's days (exactly as Google reports it). */
  spend: Map<string, Map<string, number>>;
  /** LSA per month (whole month, for the average). */
  lsa: Map<string, LsaMonth>;
  /** LSA leads credited back inside the report's days, and their ESTIMATED value (count × month average). Not subtracted from spend. */
  lsaCredited: number;
  lsaEstCredits: number;
  /** Non-LSA campaign spend per month inside the report's days. */
  campaigns: { month: string; name: string; spend: number }[];
  timeZone: string;
};

/**
 * Synced spend for the given report months, clipped to the report's days (fromDay..toDay; null fromDay = all time).
 * Only months fully synced (coveredFrom on or before the 1st) are included.
 */
export async function syncedSpend(months: string[], fromDay: string | null, toDay: string): Promise<SyncedSpend> {
  const empty: SyncedSpend = { accountId: null, coveredFrom: null, coveredMonths: new Set(), spend: new Map(), lsa: new Map(), lsaCredited: 0, lsaEstCredits: 0, campaigns: [], timeZone: "America/Phoenix" };
  const cfg = await getAdsConfig().catch(() => null);
  if (!cfg?.customerId) return empty;
  // Accounts connected before coverage was tracked: the first successful pull's window.
  let coveredFrom = cfg.coveredFrom ?? null;
  if (!coveredFrom) { const last = await getAdsLastRun().catch(() => null); coveredFrom = last?.ok && last.from ? last.from : null; }
  const covered = months.filter((m) => monthCovered(coveredFrom, m));
  const tz = cfg.timeZone || "America/Phoenix";
  if (!covered.length) return { ...empty, accountId: cfg.customerId, coveredFrom, timeZone: tz };
  const start = `${covered[0]}-01`, endExcl = `${nextMonth(covered[covered.length - 1])}-01`;
  const [days, leads] = await Promise.all([
    db.adSpendDay.findMany({ where: { platform: "google_ads", accountId: cfg.customerId, date: { gte: start, lt: endExcl } }, select: { date: true, campaignName: true, sourceName: true, cost: true } }),
    // A day either side, since receivedAt is UTC and the month is in the account's time zone.
    db.lsaLead.findMany({ where: { accountId: cfg.customerId, receivedAt: { gte: new Date(new Date(`${start}T00:00:00Z`).getTime() - 86_400_000), lt: new Date(new Date(`${endExcl}T00:00:00Z`).getTime() + 86_400_000) } },
      select: { charged: true, creditState: true, receivedAt: true } }),
  ]);
  const inDays = (day: string) => (!fromDay || day >= fromDay) && day <= toDay;
  const leadDays = leads.map((l) => ({ ...l, day: dayIn(l.receivedAt, tz) })).filter((l) => l.day >= start && l.day < endExcl);
  const coveredSet = new Set(covered);

  const lsa = new Map<string, LsaMonth>();
  for (const m of covered) {
    const cost = days.filter((d) => d.sourceName === LSA_SOURCE && d.date.startsWith(m)).reduce((a, d) => a + Number(d.cost), 0);
    lsa.set(m, lsaMonth(cost, leadDays.filter((l) => l.day.startsWith(m))));
  }
  const spend = new Map<string, Map<string, number>>();
  const add = (source: string, month: string, v: number) => {
    const byMonth = spend.get(source) ?? new Map<string, number>();
    byMonth.set(month, r2((byMonth.get(month) ?? 0) + v));
    spend.set(source, byMonth);
  };
  const campaignMap = new Map<string, number>();
  for (const d of days) {
    if (!inDays(d.date)) continue;
    const month = d.date.slice(0, 7);
    add(d.sourceName, month, Number(d.cost));
    if (d.sourceName !== LSA_SOURCE) campaignMap.set(`${month}\u0000${d.campaignName}`, (campaignMap.get(`${month}\u0000${d.campaignName}`) ?? 0) + Number(d.cost));
  }
  // LSA leads credited back inside the report's days, valued at the month's average. Shown as an estimate only:
  // Google doesn't document whether its cost figure already takes credits out, so spend is never reduced by this.
  let lsaCredited = 0, lsaEstCredits = 0;
  for (const m of covered) {
    const credited = leadDays.filter((l) => l.day.startsWith(m) && inDays(l.day) && l.charged && l.creditState === "CREDITED").length;
    lsaCredited += credited;
    const avg = lsa.get(m)?.avg;
    if (credited && avg !== null && avg !== undefined) lsaEstCredits = r2(lsaEstCredits + credited * avg);
  }
  const campaigns = [...campaignMap].map(([k, v]) => { const [month, name] = k.split("\u0000"); return { month, name, spend: r2(v) }; });
  return { accountId: cfg.customerId, coveredFrom, coveredMonths: coveredSet, spend, lsa, lsaCredited, lsaEstCredits, campaigns, timeZone: tz };
}

/** The LSA lead in Google's records for each of these customers (matched by phone during the nightly pull). */
export async function lsaLeadsForCustomers(customerIds: string[]) {
  if (!customerIds.length) return [];
  return db.lsaLead.findMany({ where: { customerId: { in: customerIds } }, select: { customerId: true, charged: true, creditState: true, receivedAt: true, leadType: true }, orderBy: { receivedAt: "asc" } });
}
