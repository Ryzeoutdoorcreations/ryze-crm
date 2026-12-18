/**
 * Synced Google Ads / LSA spend for reports (David 2026-12-16): loads what the nightly Google Ads pull saved (AdSpendDay,
 * LsaLead) for the months a report covers. The rules themselves are in src/lib/ad-spend-core.ts.
 */
import "server-only";
import { db } from "./db";
import { getAdsConfig, getAdsLastRun } from "./google-ads";
import { LSA_SOURCE } from "./google-ads-core";
import { completeDays, googleZoneStatus, lsaMonth, monthCovered, type DayRange, type LsaMonth } from "./ad-spend-core";
import { ARIZONA, dayIn } from "./google-ads-core";

const r2 = (v: number) => Math.round(v * 100) / 100;

const nextMonth = (m: string) => { const [y, mm] = m.split("-").map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`; };

export type SyncedSpend = {
  /** Google Ads account the numbers come from; null = not connected / nothing synced. */
  accountId: string | null;
  /** Why Google's figures can't be used for this report (time zone missing / invalid / not Arizona's clock); null = fine. */
  zoneProblem: string | null;
  /** Days fully synced (spend + LSA leads), merged into ranges. */
  synced: DayRange[];
  /** Months in the report that use synced spend (instead of the typed box): every day synced, no gaps. */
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

/** The fully synced days for the connected account, or [] when nothing counts yet. */
export async function syncedRanges(): Promise<{ accountId: string | null; synced: DayRange[]; timeZone: string | null; timeZoneFrom: string | null }> {
  const cfg = await getAdsConfig().catch(() => null);
  const tz = cfg?.timeZone ?? null, from = cfg?.timeZoneFrom ?? null;
  if (!cfg?.customerId) return { accountId: null, synced: [], timeZone: tz, timeZoneFrom: from };
  if (cfg.synced) return { accountId: cfg.customerId, synced: cfg.synced, timeZone: tz, timeZoneFrom: from };
  // Connected before synced days were tracked: only the last pull, and only if it fully worked for this same account.
  const last = await getAdsLastRun().catch(() => null);
  const ok = !!last?.ok && !last.lsaError && !!last.from && !!last.to && (!last.accountId || last.accountId === cfg.customerId);
  const complete = ok ? completeDays({ from: last!.from!, to: last!.to! }) : null;
  return { accountId: cfg.customerId, synced: complete ? [complete] : [], timeZone: tz, timeZoneFrom: from };
}

/**
 * Synced spend for the given report months, clipped to the report's days (fromDay..toDay; null fromDay = all time).
 * Only months with every day fully synced are included (see monthCovered).
 */
export async function syncedSpend(months: string[], fromDay: string | null, toDay: string): Promise<SyncedSpend> {
  const empty: SyncedSpend = { accountId: null, zoneProblem: null, synced: [], coveredMonths: new Set(), spend: new Map(), lsa: new Map(), lsaCredited: 0, lsaEstCredits: 0, campaigns: [], timeZone: "America/Phoenix" };
  const { accountId, synced, timeZone: gz, timeZoneFrom } = await syncedRanges();
  if (!accountId) return empty;
  // Google's days only count when the account keeps Arizona's clock for the whole report; otherwise nothing from
  // Google is used (typed spend only) and the report says why.
  const zone = googleZoneStatus(gz, timeZoneFrom, months);
  if (!zone.ok) return { ...empty, accountId, zoneProblem: zone.reason };
  const tz = ARIZONA;
  const today = dayIn(new Date(), tz);
  const covered = months.filter((m) => monthCovered(synced, m, today));
  if (!covered.length) return { ...empty, accountId, synced, timeZone: tz };
  const start = `${covered[0]}-01`, endExcl = `${nextMonth(covered[covered.length - 1])}-01`;
  const [days, leads] = await Promise.all([
    db.adSpendDay.findMany({ where: { platform: "google_ads", accountId, date: { gte: start, lt: endExcl } }, select: { date: true, campaignName: true, sourceName: true, cost: true } }),
    // A day either side, since receivedAt is UTC and the month is in the account's time zone.
    db.lsaLead.findMany({ where: { accountId, receivedAt: { gte: new Date(new Date(`${start}T00:00:00Z`).getTime() - 86_400_000), lt: new Date(new Date(`${endExcl}T00:00:00Z`).getTime() + 86_400_000) } },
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
  return { accountId, zoneProblem: null, synced, coveredMonths: coveredSet, spend, lsa, lsaCredited, lsaEstCredits, campaigns, timeZone: tz };
}

const LEAD_SELECT = { googleId: true, customerId: true, charged: true, creditState: true, receivedAt: true, leadType: true, name: true, phone: true } as const;

/**
 * Google's LSA leads from the connected account only: every lead received in [from, to), plus any lead of these
 * customers in [from, to) widened by `padDays` (so a deal near the edge of a report still finds its lead).
 */
export async function lsaLeadsAround(accountId: string, from: Date | undefined, to: Date, customerIds: string[], padDays: number) {
  const pad = padDays * 86_400_000;
  const inPeriod = await db.lsaLead.findMany({ where: { accountId, receivedAt: { ...(from ? { gte: from } : {}), lt: to } }, select: LEAD_SELECT });
  // Then every lead, either side of the period, of the deals' customers AND of the period's leads' customers, so a
  // competing lead just outside the period is seen for both lists.
  const custIds = [...new Set([...customerIds, ...inPeriod.map((l) => l.customerId).filter((c): c is string => !!c)])];
  const ofCustomers = custIds.length ? await db.lsaLead.findMany({ where: { accountId, customerId: { in: custIds }, receivedAt: { ...(from ? { gte: new Date(from.getTime() - pad) } : {}), lt: new Date(to.getTime() + pad) } }, select: LEAD_SELECT }) : [];
  const byId = new Map([...inPeriod, ...ofCustomers].map((l) => [l.googleId, l]));
  return { inPeriod, all: [...byId.values()] };
}
