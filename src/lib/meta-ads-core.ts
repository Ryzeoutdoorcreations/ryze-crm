/**
 * Meta (Facebook / Instagram) ad spend, reporting only: the parts with no database or network (requests, parsing, dates,
 * coverage, error messages), so they can be tested on their own with fixtures (tests/meta-ads.test.ts). The server side
 * is src/lib/meta-ads.ts. Review branch (David 2026-12-17): off unless META_ADS_SYNC_ENABLED=true; no schedule.
 *
 * Rules (David 2026-12-17):
 *  - Read only. The only requests are GET me/adaccounts, GET act_<id> and GET act_<id>/insights; requestPath() refuses
 *    anything else, and every call is GET.
 *  - The ad account is picked explicitly by the Owner from the accounts the token can see. Never guessed, never picked
 *    automatically, even when the token sees only one; RyzeOS shows Meta's own name for each account and nothing more.
 *  - A day only counts as synced when the whole pull for it succeeded (every page). Failures change nothing already saved
 *    and add no coverage. A month uses Meta's numbers in reports only when every day of it (up to yesterday) is covered.
 *  - Meta reports spend per campaign per day, never per lead. Anything per lead is an AVERAGE and must be labelled so.
 *
 * Arizona days from Meta's hourly figures (David 2026-12-18, after his Graph API Explorer spot checks): Meta reports in
 * the AD ACCOUNT's time zone (Ryze's is America/Los_Angeles, one hour off Arizona from November to March), so spend is
 * pulled per campaign per HOUR (breakdowns=hourly_stats_aggregated_by_advertiser_time_zone) and each hour is put on the
 * Arizona day it falls in. Every account day used must check out: its hours add up to Meta's own daily account total,
 * and every hour's campaign rows add up to the account's figure for that hour. An Arizona day counts only when every
 * account day that has hours in it checked out. Days Meta returns nothing for stay unconfirmed (never assumed $0).
 */

import { addRange, campaignKey, campaignMatches, daysCovered, floor2, type DayRange } from "./ad-spend-core";
import { ARIZONA, isValidZone, zoneMatchesArizona, zoneOffsetMinutes } from "./google-ads-core";

export const META_SOURCE = "Meta";
export const META_PLATFORM = "meta_ads";
/**
 * Marketing API version. v27.0 is current (Meta's versioning guide, checked 2026-12-17). META_GRAPH_API_VERSION may
 * override it, but only with a well-formed version no older than this one (parseGraphVersion). The Instagram code
 * (src/lib/instagram.ts) keeps its own version and isn't affected.
 */
export const DEFAULT_GRAPH_VERSION = "v27.0";
export const MIN_GRAPH_MAJOR = 27;

/**
 * A version override must be exactly "v<major>.0" (Meta's versions all end in .0), major 27–99. Anything else, including
 * spaces inside, a path, "latest", or an older version, is refused, so a typo can't send requests somewhere unexpected
 * or onto an expiring version. Empty → the default.
 */
export function parseGraphVersion(v: string | null | undefined): { ok: true; version: string } | { ok: false; error: string } {
  const t = (v ?? "").trim();
  if (!t) return { ok: true, version: DEFAULT_GRAPH_VERSION };
  const m = /^v(\d{2})\.0$/.exec(t);
  if (!m) return { ok: false, error: `META_GRAPH_API_VERSION must look like ${DEFAULT_GRAPH_VERSION} (or be left empty).` };
  if (Number(m[1]) < MIN_GRAPH_MAJOR) return { ok: false, error: `META_GRAPH_API_VERSION ${t} is older than ${DEFAULT_GRAPH_VERSION}; use ${DEFAULT_GRAPH_VERSION} or newer (or leave it empty).` };
  return { ok: true, version: t };
}
/** Days pulled again on every run: Meta keeps adjusting recent spend for a few weeks. */
export const META_RESYNC_DAYS = 30;
/** Meta's insights page size, and a hard stop on pages so a looping cursor can't run forever (per request chunk). */
export const PAGE_LIMIT = 500;
export const MAX_PAGES = 40;
/** Hourly rows are ~24× the daily ones, so the days are asked for in chunks of this many days (a few at once), each
 *  paged on its own with the same strict cursor rules. 40 pages × 500 rows per 8-day chunk ≈ 100 campaigns spending every hour. */
export const CHUNK_DAYS = 8;
export const CHUNKS_AT_ONCE = 4;
/** Meta's hourly breakdown, by the ad account's own clock (the only hourly breakdown that has spend for the account). */
export const HOURLY_BREAKDOWN = "hourly_stats_aggregated_by_advertiser_time_zone";
/** Marker saved with coverage: days are Arizona days built from Meta's hourly figures. Anything else = older daily data. */
export const DAY_BASIS = "arizona-hourly" as const;

const DAY = 86_400_000;
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// ───────────── ad account ids ─────────────

/** "act_1234", "1234" → "1234"; anything that isn't 5–20 digits → "". */
export function normAdAccountId(v: string | null | undefined) {
  const d = String(v ?? "").trim().replace(/^act_/i, "");
  return /^\d{5,20}$/.test(d) ? d : "";
}
export const actId = (id: string) => `act_${id}`;

// ───────────── requests (GET only, fixed paths) ─────────────

export type MetaRequest = { path: string; params: Record<string, string> };

/** Only these Graph paths are ever requested. */
export function requestPath(path: string) {
  if (/^me\/adaccounts$/.test(path) || /^act_\d{5,20}$/.test(path) || /^act_\d{5,20}\/insights$/.test(path)) return path;
  throw new Error("RyzeOS only reads Meta ad accounts and their spend.");
}

/** The ad accounts the token can see, with Meta's own name for each. */
export const accountsRequest = (after?: string): MetaRequest => ({
  path: "me/adaccounts",
  params: { fields: "account_id,name,currency,timezone_name,account_status", limit: "100", ...(after ? { after } : {}) },
});

/** The picked account's name, currency and time zone (Meta's dates are in the account's time zone). */
export const accountRequest = (id: string): MetaRequest => ({
  path: requestPath(actId(normAdAccountId(id) || "0")),
  params: { fields: "account_id,name,currency,timezone_name,account_status" },
});

/**
 * An insights request for from..to (the ad account's days, both included); `hourly` adds the hourly breakdown.
 * Meta's Insights: time_increment defaults to all_days (one row for the whole range); an integer N asks for N-day slices,
 * so "1" = one row per day; it is ignored when time_ranges (plural) is sent, so only time_range (singular) is used here,
 * never time_ranges or date_preset. parseHourly() and parseAccountTotals() reject any row that isn't exactly one day,
 * so if Meta ever answered with all_days or longer slices, nothing would be saved.
 *  Days or hours with no row are not assumed to be $0: see accountTotalsRequest and checkAccountDays.
 */
export function insightsRequest(id: string, from: string, to: string, after?: string, level: "campaign" | "account" = "campaign", hourly = false): MetaRequest {
  const acct = normAdAccountId(id);
  if (!acct) throw new Error("Pick a Meta ad account first.");
  if (!isDay(from) || !isDay(to) || from > to) throw new Error("Dates must be YYYY-MM-DD, from on or before to");
  return {
    path: requestPath(`${actId(acct)}/insights`),
    params: {
      level, time_increment: "1", limit: String(PAGE_LIMIT),
      fields: level === "campaign"
        ? "campaign_id,campaign_name,objective,spend,impressions,clicks,date_start,date_stop,account_currency"
        : "spend,date_start,date_stop,account_currency",
      time_range: JSON.stringify({ since: from, until: to }),
      ...(hourly ? { breakdowns: HOURLY_BREAKDOWN } : {}),
      ...(after ? { after } : {}),
    },
  };
}

/**
 * The account's own total spend per day for the same days (level=account). Used only to CONFIRM days: an account day
 * checks out only when Meta returned an account-level row for it and the account's hours add up to it (checkAccountDays). RyzeOS doesn't assume
 * anything about days Meta returns no row for (Meta's docs don't say whether a no-spend day gets a row), so those days
 * stay unconfirmed and reports keep using the typed spend for their month.
 */
export const accountTotalsRequest = (id: string, from: string, to: string, after?: string) => insightsRequest(id, from, to, after, "account");
/** The same days split by hour of the ad account's clock, at campaign or account level (one row per day per hour). */
export const hourlyRequest = (id: string, from: string, to: string, level: "campaign" | "account", after?: string) => insightsRequest(id, from, to, after, level, true);

/** Full URL for a request. The token is never put in the URL: it goes in the Authorization header. */
export function requestUrl(base: string, req: MetaRequest) {
  const q = new URLSearchParams(req.params);
  if (q.has("access_token")) throw new Error("The token never goes in the URL.");
  return `${base.replace(/\/$/, "")}/${requestPath(req.path)}?${q}`;
}

// ───────────── replies ─────────────

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const s = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : NaN; };
/** A spend amount: a plain non-negative decimal ("12", "12.3", "12.34", also as a number). Missing, empty, null, "1e3", "1,234" → null. */
export function money(v: unknown): number | null {
  const t = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : typeof v === "string" ? v.trim() : "";
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100) / 100;
}

/**
 * The cursor for the next page, or null when this is the last page (no paging.next). A reply that says there is a next
 * page but gives no cursor to ask for it is incomplete: that throws, so a pull never stops early and calls itself done.
 */
export function nextCursor(reply: unknown): string | null {
  const p = o(o(reply).paging);
  if (!p.next) return null;
  const after = s(o(p.cursors).after);
  if (!after) throw new Error("Meta said there was another page but gave no way to ask for it; nothing was saved.");
  return after;
}

export type MetaAccount = { id: string; name: string | null; currency: string | null; timeZone: string | null; status: number | null };

export function parseAccount(v: unknown): MetaAccount | null {
  const a = o(v);
  const id = normAdAccountId(s(a.account_id) ?? s(a.id));
  if (!id) return null;
  const st = Number(a.account_status);
  return { id, name: s(a.name), currency: s(a.currency), timeZone: s(a.timezone_name), status: Number.isFinite(st) ? st : null };
}
export const parseAccounts = (reply: unknown): MetaAccount[] =>
  (Array.isArray(o(reply).data) ? (o(reply).data as unknown[]) : []).map(parseAccount).filter((a): a is MetaAccount => !!a);

export type MetaSpendRow = { date: string; campaignId: string; campaignName: string; channel: string | null; sourceName: string; cost: number; clicks: number; impressions: number; conversions: number };

/** A spend amount in whole CENTS, strictly: a plain non-negative decimal with at most 2 decimals ("12", "12.3", "12.34",
 *  also as a number). Anything else (missing, empty, "1e3", "1,234", "12.345") → null, so sums are exact and an amount
 *  RyzeOS can't represent exactly is refused, never rounded. Used for every figure of the hourly pull. */
export function cents(v: unknown): number | null {
  const t = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : typeof v === "string" ? v.trim() : "";
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

/** Meta's hour bucket label "HH:00:00 - HH:59:59" (same HH, 00–23) → the hour; anything else → null. */
export function parseHourLabel(v: unknown): number | null {
  const m = typeof v === "string" ? /^(\d{2}):00:00 - (\d{2}):59:59$/.exec(v.trim()) : null;
  if (!m || m[1] !== m[2]) return null;
  const h = Number(m[1]);
  return h >= 0 && h <= 23 ? h : null;
}

/** One hourly insights row: an ad-account-clock day + hour, and (campaign level) the campaign. Amounts in cents. */
export type HourRow = { day: string; hour: number; campaignId: string | null; campaignName: string | null; channel: string | null; cents: number; clicks: number; impressions: number };

/**
 * Hourly insights rows → HourRow. Strict, like the daily parser was: a row that isn't one day inside the window, has no
 * valid hour label, (campaign level) no campaign, another currency, or a spend that isn't an exact cents amount throws,
 * so a bad reply never saves anything. $0 rows are kept here (they still count for duplicate checks).
 */
export function parseHourly(reply: unknown, window: { from: string; to: string }, currency: string, level: "campaign" | "account"): HourRow[] {
  const data = o(reply).data;
  if (!Array.isArray(data)) throw new Error("Meta's hourly spend reply had no data list.");
  const out: HourRow[] = [];
  for (const r of data) {
    const x = o(r);
    const day = s(x.date_start), stop = s(x.date_stop);
    if (!day || !isDay(day) || day !== stop) throw new Error("Meta sent an hourly spend row that isn't for a single day.");
    if (day < window.from || day > window.to) throw new Error("Meta sent spend outside the days asked for.");
    const hour = parseHourLabel(x[HOURLY_BREAKDOWN]);
    if (hour === null) throw new Error("Meta sent an hourly spend row without a clear hour; nothing was saved.");
    const campaignId = level === "campaign" ? s(x.campaign_id) : null;
    if (level === "campaign" && !campaignId) throw new Error("Meta sent a spend row with no campaign.");
    const cur = s(x.account_currency);
    if (cur && cur !== currency) throw new Error(`Meta sent spend in ${cur}, but the account is in ${currency}.`);
    const c = cents(x.spend);
    if (c === null) throw new Error("Meta sent an hourly spend amount that isn't a plain amount in dollars and cents; nothing was saved.");
    const clicks = num(x.clicks), impressions = num(x.impressions);
    out.push({ day, hour, campaignId, campaignName: level === "campaign" ? s(x.campaign_name) : null, channel: level === "campaign" ? s(x.objective) : null, cents: c,
      clicks: Number.isNaN(clicks) ? 0 : Math.round(clicks), impressions: Number.isNaN(impressions) ? 0 : Math.round(impressions) });
  }
  return out;
}

/** level=account daily rows → day → total spend. Strict; a day listed twice throws. `amount` = how spend is read (dollars). */
export function parseAccountTotals(reply: unknown, window: { from: string; to: string }, currency: string, amount: (v: unknown) => number | null = money): Map<string, number> {
  const data = o(reply).data;
  if (!Array.isArray(data)) throw new Error("Meta's account total reply had no data list.");
  const out = new Map<string, number>();
  for (const r of data) {
    const x = o(r);
    const date = s(x.date_start), stop = s(x.date_stop);
    if (!date || !isDay(date) || date !== stop) throw new Error("Meta sent an account total that isn't for a single day.");
    if (date < window.from || date > window.to) throw new Error("Meta sent an account total outside the days asked for.");
    const cur = s(x.account_currency);
    if (cur && cur !== currency) throw new Error(`Meta sent spend in ${cur}, but the account is in ${currency}.`);
    const spend = amount(x.spend);
    if (spend === null) throw new Error("Meta sent an account total with no spend amount; nothing was saved.");
    if (out.has(date)) throw new Error("Meta sent the account total for one day twice; nothing was saved.");
    out.set(date, spend);
  }
  return out;
}
/** Exact-cents dollars for parseAccountTotals in the hourly pull. */
export const strictDollars = (v: unknown) => { const c = cents(v); return c === null ? null : c / 100; };

/**
 * One AD-ACCOUNT day's check (Meta's own clock). Confirmed only when:
 *  - Meta returned the account's daily total for it (no total = "no_total": a day with nothing returned stays unconfirmed,
 *    never assumed $0; David 2026-12-18: Meta returns empty lists for a no-spend day, not an explicit 0);
 *  - the account's hourly figures add up to that daily total, to the cent;
 *  - every hour's campaign rows add up to the account's figure for that hour (an hour on one side only counts as a mismatch).
 */
export type AccountDayCheck = { day: string; status: "confirmed" | "no_total" | "mismatch"; dailyTotal: number | null; hourlySum: number; campaignSum: number; badHours: number[] };

export function checkAccountDays(days: string[], accountHours: HourRow[], campaignHours: HourRow[], totalsCents: Map<string, number>, unplaceable: Set<string> = new Set()): AccountDayCheck[] {
  // An hour sent twice (Meta doesn't document how it labels a clock-change hour, e.g. the doubled 1 AM) or spend in an
  // hour that can't be put on one Arizona day makes THAT account day a mismatch; the rest of the pull still counts.
  // Only the first copy of a repeated hour is added up, so nothing is counted twice (arizonaRows does the same).
  const acct = new Map<string, number>(), camp = new Map<string, number>(), seen = new Set<string>(), bad = new Map<string, Set<number>>();
  const flag = (r: HourRow) => bad.set(r.day, (bad.get(r.day) ?? new Set<number>()).add(r.hour));
  for (const r of accountHours) {
    const k = `${r.day}|${r.hour}`;
    if (acct.has(k)) { flag(r); continue; }
    acct.set(k, r.cents);
    if (r.cents > 0 && unplaceable.has(k)) flag(r);
  }
  for (const r of campaignHours) {
    const k = `${r.day}|${r.hour}`, kc = `${k}|${r.campaignId}`;
    if (seen.has(kc)) { flag(r); continue; }
    seen.add(kc);
    camp.set(k, (camp.get(k) ?? 0) + r.cents);
    if (r.cents > 0 && unplaceable.has(k)) flag(r);
  }
  return days.map((day) => {
    let hourlySum = 0, campaignSum = 0;
    const badHours = new Set<number>(bad.get(day) ?? []);
    for (let h = 0; h < 24; h++) {
      const a = acct.get(`${day}|${h}`) ?? 0, c = camp.get(`${day}|${h}`) ?? 0;
      hourlySum += a; campaignSum += c;
      if (a !== c) badHours.add(h);
    }
    const total = totalsCents.has(day) ? totalsCents.get(day)! : null;
    const status = total === null ? "no_total" as const : total === hourlySum && !badHours.size ? "confirmed" as const : "mismatch" as const;
    return { day, status, dailyTotal: total === null ? null : total / 100, hourlySum: hourlySum / 100, campaignSum: campaignSum / 100, badHours: [...badHours].sort((x, y) => x - y) };
  });
}

// ───────────── ad account clock → Arizona days ─────────────

const HOUR_MS = 3_600_000;
const offsetsCache = new Map<string, number[]>();
/** Every UTC offset (minutes) the zone uses from the day before to the day after this day. */
function offsetsAround(day: string, tz: string): number[] {
  const key = `${tz}|${day}`;
  const hit = offsetsCache.get(key);
  if (hit) return hit;
  const set = new Set<number>(), start = Date.parse(`${day}T00:00:00Z`) - 36 * HOUR_MS;
  for (let t = start; t <= start + 96 * HOUR_MS; t += HOUR_MS / 2) set.add(zoneOffsetMinutes(new Date(t), tz));
  const out = [...set];
  offsetsCache.set(key, out);
  return out;
}
const ARIZONA_OFFSET = -420;

/**
 * The Arizona day an hour of the ad account's clock falls in, or an error. Works for any real zone, not only Los Angeles:
 *  - the zone's offset must differ from Arizona's by whole hours everywhere near that day, else the zone is refused (an
 *    hour bucket could then straddle Arizona midnight, and Meta's figures can't be split inside an hour);
 *  - every reading of the bucket (its first and last second, under each offset the zone really uses at that clock time,
 *    or, for a clock time that doesn't exist on a spring-forward day, under each offset the zone uses that day) must land
 *    on the SAME Arizona day; otherwise it's an error. So daylight-saving days need no guess about how Meta labels them:
 *    the doubled 1 AM on the fall-back day and a 2 AM bucket on the spring-forward day both stay on one Arizona day.
 */
export function arizonaDayOfHour(day: string, hour: number, tz: string): string {
  const days = arizonaDaysOfHour(day, hour, tz);
  if (days.length !== 1) throw new MetaError(`Meta's ${hour}:00 hour on ${day} (${tz}) can't be put on one Arizona day; nothing was saved.`, 0);
  return days[0];
}

/**
 * Every Arizona day a bucket of the ad account's clock could fall in (sorted): one for almost every hour; two only for
 * a clock-change hour that straddles Arizona midnight under different readings (e.g. New York's missing 2 AM on its
 * spring-forward day). Throws for an unknown zone or one that isn't a whole number of hours from Arizona.
 */
export function arizonaDaysOfHour(day: string, hour: number, tz: string): string[] {
  if (!isValidZone(tz)) throw new MetaError(`Unknown time zone "${tz}"`, 0);
  if (!isDay(day) || !Number.isInteger(hour) || hour < 0 || hour > 23) throw new MetaError("Not a day and hour.", 0);
  const offs = offsetsAround(day, tz);
  if (offs.some((off) => (off - ARIZONA_OFFSET) % 60 !== 0))
    throw new MetaError(`The Meta ad account's time zone ${tz} isn't a whole number of hours from Arizona time, so its hours can't be put on Arizona days; nothing was saved.`, 0);
  const local = Date.parse(`${day}T00:00:00Z`) + hour * HOUR_MS;
  const days = new Set<string>();
  for (const edge of [local, local + HOUR_MS - 1000]) {
    const all = offs.map((off) => ({ off, at: edge - off * 60_000 }));
    const real = all.filter((c) => zoneOffsetMinutes(new Date(c.at), tz) === c.off);
    for (const c of real.length ? real : all) days.add(dayIn(new Date(c.at), ARIZONA));
  }
  return [...days].sort();
}

/**
 * For account days from..to (Meta's clock): which Arizona day each hour lands on, and for each Arizona day the account
 * days that have hours in it. An hour that can't be put on one Arizona day goes in `unplaceable` (not in hourDay), and
 * its account day counts as a source of every Arizona day it could fall in. Such an hour only matters if Meta sends
 * spend for it: then that account day is a mismatch (checkAccountDays), so none of those Arizona days is confirmed.
 * The rest of the pull still counts (review 2026-12-18: one clock-change hour no longer blocks the whole 30 days).
 */
export function arizonaMap(from: string, to: string, tz: string) {
  const hourDay = new Map<string, string>(), sources = new Map<string, Set<string>>(), unplaceable = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) for (let h = 0; h < 24; h++) {
    const azs = arizonaDaysOfHour(d, h, tz);
    if (azs.length === 1) hourDay.set(`${d}|${h}`, azs[0]); else unplaceable.add(`${d}|${h}`);
    for (const az of azs) sources.set(az, (sources.get(az) ?? new Set<string>()).add(d));
  }
  return { hourDay, sources, unplaceable };
}

/**
 * Arizona days of the window, from checked account days. An Arizona day is "confirmed" only when every account day with
 * hours in it was pulled and confirmed; "incomplete" when one of them wasn't pulled (e.g. it isn't over yet on Meta's
 * clock); otherwise the worst of its account days ("mismatch" before "no_total").
 */
/** accountTotal = the account's own hourly figures placed on this Arizona day (only when confirmed). */
export type DayCheck = { day: string; status: "confirmed" | "no_total" | "mismatch" | "incomplete"; accountTotal: number | null; campaignSum: number; sourceDays?: string[] };

export function arizonaDayChecks(window: { from: string; to: string }, sources: Map<string, Set<string>>, accountChecks: AccountDayCheck[], hourDay: Map<string, string>, accountHours: HourRow[], campaignHours: HourRow[]): DayCheck[] {
  const byDay = new Map(accountChecks.map((c) => [c.day, c]));
  const acct = new Map<string, number>(), camp = new Map<string, number>(), seen = new Set<string>();
  const put = (m: Map<string, number>, r: HourRow, key: string) => {
    if (seen.has(key)) return; // repeated hours counted once
    seen.add(key);
    const az = hourDay.get(`${r.day}|${r.hour}`); if (az) m.set(az, (m.get(az) ?? 0) + r.cents);
  };
  accountHours.forEach((r) => put(acct, r, `a|${r.day}|${r.hour}`)); campaignHours.forEach((r) => put(camp, r, `c|${r.day}|${r.hour}|${r.campaignId}`));
  const out: DayCheck[] = [];
  for (let d = window.from; d <= window.to; d = addDays(d, 1)) {
    const src = [...(sources.get(d) ?? [])].sort();
    const checks = src.map((s) => byDay.get(s));
    const status: DayCheck["status"] = !src.length || checks.some((c) => !c) ? "incomplete"
      : checks.some((c) => c!.status === "mismatch") ? "mismatch" : checks.some((c) => c!.status === "no_total") ? "no_total" : "confirmed";
    out.push({ day: d, status, sourceDays: src, campaignSum: (camp.get(d) ?? 0) / 100, accountTotal: status === "confirmed" ? (acct.get(d) ?? 0) / 100 : null });
  }
  return out;
}

/**
 * Campaign hours → spend rows per ARIZONA day per campaign, for the window's days that aren't "incomplete" (a day missing
 * hours from an account day that wasn't pulled isn't saved at all). $0 totals are dropped. The name is the one Meta
 * gave on the campaign's latest hour that day.
 */
export function arizonaRows(window: { from: string; to: string }, checks: DayCheck[], hourDay: Map<string, string>, campaignHours: HourRow[]): MetaSpendRow[] {
  const keep = new Set(checks.filter((c) => c.status !== "incomplete").map((c) => c.day));
  const acc = new Map<string, MetaSpendRow & { c: number; at: string }>(), seen = new Set<string>();
  for (const r of campaignHours) {
    const kh = `${r.day}|${r.hour}|${r.campaignId}`;
    if (seen.has(kh)) continue; // a repeated hour is counted once (its day is already a mismatch)
    seen.add(kh);
    const az = hourDay.get(`${r.day}|${r.hour}`);
    if (!az || az < window.from || az > window.to || !keep.has(az)) continue;
    const k = `${az}\u0000${r.campaignId}`, at = `${r.day}|${String(r.hour).padStart(2, "0")}`;
    const cur = acc.get(k) ?? { date: az, campaignId: r.campaignId!, campaignName: "", channel: null, sourceName: META_SOURCE, cost: 0, clicks: 0, impressions: 0, conversions: 0, c: 0, at: "" };
    cur.c += r.cents; cur.clicks += r.clicks; cur.impressions += r.impressions;
    if (at >= cur.at) { cur.at = at; cur.campaignName = r.campaignName ?? `Campaign ${r.campaignId}`; cur.channel = r.channel; }
    acc.set(k, cur);
  }
  return [...acc.values()].filter((r) => r.c > 0).sort((a, b) => a.date.localeCompare(b.date) || a.campaignId.localeCompare(b.campaignId))
    .map((r) => ({ date: r.date, campaignId: r.campaignId, campaignName: r.campaignName, channel: r.channel, sourceName: r.sourceName, cost: r.c / 100, clicks: r.clicks, impressions: r.impressions, conversions: r.conversions }));
}

/** Confirmed days → ranges. */
export function confirmedRanges(checks: DayCheck[]): DayRange[] {
  const out: DayRange[] = [];
  for (const c of checks) {
    if (c.status !== "confirmed") continue;
    const last = out[out.length - 1];
    if (last && last.to === addDays(c.day, -1)) last.to = c.day; else out.push({ from: c.day, to: c.day });
  }
  return out;
}

/** Removes a window from synced ranges (so a re-pull that can't confirm a day takes away that day's earlier coverage). */
export function removeWindow(ranges: DayRange[] | null | undefined, w: DayRange): DayRange[] {
  const out: DayRange[] = [];
  for (const r of ranges ?? []) {
    if (r.to < w.from || r.from > w.to) { out.push({ ...r }); continue; }
    if (r.from < w.from) out.push({ from: r.from, to: addDays(w.from, -1) });
    if (r.to > w.to) out.push({ from: addDays(w.to, 1), to: r.to });
  }
  return out;
}

/** New coverage after a pull: the window's old coverage is replaced by exactly the days this pull confirmed. */
export function nextCoverage(ranges: DayRange[] | null | undefined, window: DayRange, checks: DayCheck[]): DayRange[] {
  let out = removeWindow(ranges, window);
  for (const r of confirmedRanges(checks)) out = addRange(out, r);
  return out;
}

// ───────────── dates and coverage ─────────────

/** YYYY-MM-DD in a time zone. Same one rule as Google's (google-ads-core): an unknown zone throws, never guessed. */
export function dayIn(at: Date, timeZone: string) {
  if (!isValidZone(timeZone)) throw new MetaError(`Unknown time zone "${timeZone}"`, 0);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/**
 * Whether Meta's numbers can be used for a report covering these months (Arizona days), with the same rule as Google's
 * (googleZoneStatus, c780a86). Meta reports insights in the AD ACCOUNT's time zone, so its days only line up exactly
 * with Arizona report days when that zone keeps Arizona's clock (UTC-7) for the whole period. Anything else (no zone
 * saved, a zone not read from Meta on a successful pull, not a real zone, or a zone that differs from Arizona at any
 * time in the period) = Meta figures unavailable, with why.
 */
export function metaZoneStatus(tz: string | null | undefined, from: string | null | undefined, months: string[]): { ok: true } | { ok: false; reason: string } {
  if (!tz) return { ok: false, reason: "RyzeOS doesn't have the Meta ad account's time zone yet (it's read on the next Sync now)" };
  if (from !== "meta") return { ok: false, reason: "The Meta ad account's time zone saved in RyzeOS wasn't confirmed by a successful pull from Meta; press Sync now to re-read it" };
  if (!isValidZone(tz)) return { ok: false, reason: `The Meta ad account's time zone "${tz}" isn't a time zone RyzeOS recognises` };
  if (!months.length) return { ok: true };
  const sorted = [...months].sort();
  const [y, m] = sorted[sorted.length - 1].split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  if (!zoneMatchesArizona(tz, `${sorted[0]}-01`, lastDay))
    return { ok: false, reason: `The Meta ad account is set to ${tz}, which doesn't keep Arizona time for this whole period, so its days don't line up with the report's Arizona days` };
  return { ok: true };
}

/**
 * Whether Meta's saved figures can be used for a report of these months. Data saved by the hourly pull (dayBasis
 * "arizona-hourly") is already on Arizona days, so the ad account's clock no longer has to match Arizona's; the zone
 * must still have come from a successful pull and be real (it was used to place every hour). Older data (saved on the
 * account's own days) keeps the earlier rule, metaZoneStatus.
 */
export function metaFiguresStatus(cfg: { timeZone?: string | null; timeZoneFrom?: string | null; dayBasis?: string | null }, months: string[]): { ok: true } | { ok: false; reason: string } {
  if (cfg.dayBasis !== DAY_BASIS) {
    const z = metaZoneStatus(cfg.timeZone, cfg.timeZoneFrom, months);
    return z.ok ? z : { ok: false, reason: `${z.reason}. Sync now rebuilds Meta's days in Arizona time from its hourly figures` };
  }
  if (!cfg.timeZone) return { ok: false, reason: "RyzeOS doesn't have the Meta ad account's time zone yet (it's read on the next Sync now)" };
  if (cfg.timeZoneFrom !== "meta") return { ok: false, reason: "The Meta ad account's time zone saved in RyzeOS wasn't confirmed by a successful pull from Meta; press Sync now to re-read it" };
  if (!isValidZone(cfg.timeZone)) return { ok: false, reason: `The Meta ad account's time zone "${cfg.timeZone}" isn't a time zone RyzeOS recognises` };
  return { ok: true };
}

/**
 * The last META_RESYNC_DAYS whole days, ending YESTERDAY in the given zone (the pull passes Arizona). Today is left out
 * because its spend is still growing, so it is never marked as synced.
 */
export function metaSyncWindow(now: Date, timeZone: string, days = META_RESYNC_DAYS) {
  const to = addDays(dayIn(now, timeZone), -1);
  return { from: addDays(to, -(days - 1)), to };
}

/** Coverage uses the same rules as Google's (src/lib/ad-spend-core.ts): merged day ranges, gap-free months. */
export { addRange, monthCovered, daysCovered, type DayRange } from "./ad-spend-core";

// ───────────── matching a deal's campaign text to a Meta campaign ─────────────

/**
 * The Meta campaign a Meta deal's campaign text belongs to, or null. Deals often carry the platform in front
 * ("Meta · Boundless V2", "meta/boundless v2 / ad 3"), which the shared rule (campaignMatches) doesn't see past. So the
 * text is tried as written AND with one leading "meta" word removed, and every campaign of that month either version
 * matches is a candidate. Conservative (David 2026-12-18): exactly one distinct campaign = match; none, or more than one
 * (e.g. "Meta Boundless V2" and "Boundless V2" both exist, or two Meta campaigns share a name) = unmatched, and the lead
 * shares what's left of the Meta spend instead. Google matching is untouched (this is only used for Meta deals).
 */
export function matchMetaCampaign<T extends { month: string; name: string; ambiguous?: boolean }>(leadCampaign: string | null | undefined, month: string, campaigns: T[]):
  { status: "matched"; campaign: T } | { status: "ambiguous"; names: string[] } | { status: "none" } {
  const raw = campaignKey(leadCampaign);
  if (!raw) return { status: "none" };
  const stripped = raw.startsWith("meta ") ? raw.slice(5).trim() : "";
  const hits = campaigns.filter((c) => c.month === month && (campaignMatches(raw, c.name) || (!!stripped && campaignMatches(stripped, c.name))));
  const names = [...new Set(hits.map((c) => campaignKey(c.name)))];
  if (!hits.length) return { status: "none" };
  if (names.length > 1 || hits.length > 1 || hits[0].ambiguous) return { status: "ambiguous", names: hits.map((c) => c.name) };
  return { status: "matched", campaign: hits[0] };
}

/** Days in a window that are NOT covered, as ranges (for the Settings card: "missing 2026-11-03 → 2026-11-05"). */
export function gaps(ranges: DayRange[] | null | undefined, window: DayRange): DayRange[] {
  const out: DayRange[] = [];
  for (let d = window.from; d <= window.to; d = addDays(d, 1)) {
    if (daysCovered(ranges, d, d)) continue;
    const last = out[out.length - 1];
    if (last && last.to === addDays(d, -1)) last.to = d; else out.push({ from: d, to: d });
  }
  return out;
}

// ───────────── per-lead averages (never a lead's own price) ─────────────

/** A Meta lead's share of Meta spend: always an AVERAGE, never the lead's own price (Meta reports spend per campaign per day). */
export type MetaShare = { cost: number | null; basis: "campaign_avg" | "source_avg" | "none"; label: string };

/**
 * Shares Meta spend out over the period's Meta leads so the shares add up to the spend (to within rounding), never more:
 *  - leads whose campaign matches a synced Meta campaign split that campaign's spend (in the report's days) equally;
 *  - the other Meta leads split what is left of the Meta source's spend for the period;
 *  - campaign spend with no matching lead stays in "what is left", so it isn't lost or counted twice.
 * Each share is labelled as an average.
 */
export function shareMetaSpend(o: {
  sourceSpend: number;
  leads: { id: string; campaign: { key: string; month: string; spend: number } | null }[];
}): Map<string, MetaShare> {
  // Shares round DOWN to the cent (floor2, as the reporting code does), so Meta leads never add up to more than the spend.
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const out = new Map<string, MetaShare>();
  const byCampaign = new Map<string, { spend: number; month: string; ids: string[] }>();
  for (const l of o.leads) {
    if (!l.campaign || !(l.campaign.spend > 0)) continue;
    const c = byCampaign.get(l.campaign.key) ?? { spend: l.campaign.spend, month: l.campaign.month, ids: [] };
    c.ids.push(l.id);
    byCampaign.set(l.campaign.key, c);
  }
  let shared = 0;
  for (const c of byCampaign.values()) {
    shared += c.spend;
    const n = c.ids.length;
    const each = floor2(c.spend / n);
    for (const id of c.ids) out.set(id, each <= 0 ? { cost: null, basis: "none", label: "This campaign's Meta spend is under a cent per lead, so no cost" } : { cost: each, basis: "campaign_avg",
      label: `Average: this campaign's Meta spend in the report's days of ${c.month} ÷ its ${n} RyzeOS lead${n === 1 ? "" : "s"} then. Not this lead's own price.` });
  }
  const rest = o.leads.filter((l) => !out.has(l.id));
  const left = r2(o.sourceSpend - shared);
  // Less than a cent each after rounding down = nothing to share (never shown as $0).
  const each = rest.length ? floor2(left / rest.length) : 0;
  for (const l of rest) {
    out.set(l.id, each > 0
      ? { cost: each, basis: "source_avg", label: `Average: Meta spend in this period not already shared out to campaign-matched leads ÷ the ${rest.length} other Meta lead${rest.length === 1 ? "" : "s"}. Not this lead's own price.` }
      : { cost: null, basis: "none", label: "No Meta spend left to average after the campaign-matched leads" });
  }
  return out;
}

// ───────────── errors ─────────────

/**
 * Masks secrets in text before it is saved or shown: the exact values passed in (the server passes the real token), plus
 * anything shaped like a Meta token (EAA…), access_token=… and Bearer …. A different secret in another format that
 * isn't passed in would not be recognised.
 */
export function scrubSecrets(text: string, secrets: (string | null | undefined)[] = []) {
  let t = text;
  // The real token (and anything else passed in) is masked wherever it appears, whatever its format.
  for (const v of secrets) if (v && v.length >= 8) t = t.split(v).join("[hidden]");
  return t
    .replace(/EAA[A-Za-z0-9_-]{10,}/g, "[hidden]")
    .replace(/(access_token|appsecret_proof|client_secret)=([^&\s"']+)/gi, "$1=[hidden]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{10,}/gi, "$1[hidden]");
}

/** Turns a Graph API error into a sentence the Owner can act on. Never includes the token. */
export function metaErrorMessage(status: number, body: unknown): string {
  const e = o(o(body).error);
  const code = Number(e.code), sub = Number(e.error_subcode);
  const msg = scrubSecrets(String(e.message ?? "")).slice(0, 200);
  if (code === 190 || status === 401) return "Meta didn't accept the token (expired, revoked or wrong). Make a new system user token with ads_read and replace META_ADS_ACCESS_TOKEN in Netlify.";
  if (code === 200 || code === 10 || code === 294 || (code >= 200 && code <= 299) || status === 403)
    return "The token can't read this ad account. In Meta Business Settings, give the system user this ad account (view performance) and make sure the token has ads_read.";
  if ([4, 17, 32, 613].includes(code) || (code >= 80000 && code <= 80014)) return "Meta says RyzeOS asked too often. Nothing was changed; try again in an hour.";
  if (code === 100 && sub === 1487534) return "Meta said the request asked for too much data at once. Nothing was changed.";
  if (code === 100) return `Meta refused the request${sub ? ` (${sub})` : ""}${msg ? `: ${msg}` : ""}.`;
  if (status >= 500) return "Meta's servers had a problem. Nothing was changed; try again later.";
  return `Meta error${status ? ` ${status}` : ""}${msg ? `: ${msg}` : ""}.`;
}

// ───────────── one pull (network passed in, so tests use mocked replies) ─────────────

/**
 * One Graph reply. The server fills `requested` (the version asked for) and two of Meta's response headers:
 * `served` = facebook-api-version (the version that answered) and `warning` = X-Ad-Api-Version-Warning (sent when Meta
 * auto-upgraded a call made on a retired version). Both are optional: absent means Meta didn't say.
 */
export type MetaReply = { status: number; body: unknown; requested?: string; served?: string | null; warning?: string | null };
export type MetaGet = (req: MetaRequest) => Promise<MetaReply>;

export class MetaError extends Error { constructor(msg: string, public status: number) { super(msg); } }

/** Header text made safe to save and show: no control characters, token-shaped text masked, at most 200 characters. */
export function safeHeaderText(v: string | null | undefined, secrets: (string | null | undefined)[] = []) {
  return scrubSecrets(String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim(), secrets).slice(0, 200);
}

/**
 * Why a reply can't be trusted on version grounds, or null. Conservative: if Meta says it auto-upgraded the call, or
 * answered on a different version than asked, the reply isn't used (Meta only promises the fields of the version asked).
 */
export function versionProblem(r: MetaReply): string | null {
  const warning = safeHeaderText(r.warning);
  if (warning) return `Meta answered with a version warning ("${warning}"). Nothing was saved; check META_GRAPH_API_VERSION.`;
  const served = safeHeaderText(r.served);
  if (served && r.requested && served !== r.requested) return `Meta answered on ${served} instead of ${r.requested}. Nothing was saved; check META_GRAPH_API_VERSION.`;
  return null;
}

async function call(get: MetaGet, req: MetaRequest) {
  requestPath(req.path);
  const r = await get(req);
  const vp = versionProblem(r);
  if (vp) throw new MetaError(vp, r.status);
  if (r.status < 200 || r.status >= 300 || o(r.body).error) throw new MetaError(metaErrorMessage(r.status, r.body), r.status);
  return r.body;
}

/** Every ad account the token can see (all pages). */
export async function fetchAccounts(get: MetaGet): Promise<MetaAccount[]> {
  return (await allPages(get, accountsRequest, parseAccounts)).items;
}

/** from..to = the ARIZONA days of the window; pulledFrom..pulledTo = the ad account's days actually asked for. */
export type MetaPull = { account: MetaAccount; from: string; to: string; pulledFrom: string; pulledTo: string; rows: MetaSpendRow[]; pages: number; checks: DayCheck[]; accountChecks: AccountDayCheck[]; dayBasis: typeof DAY_BASIS };

async function allPages<T>(get: MetaGet, first: (after?: string) => MetaRequest, parse: (body: unknown) => T[]): Promise<{ items: T[]; pages: number }> {
  const items: T[] = [];
  let after: string | undefined;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await call(get, first(after));
    items.push(...parse(body));
    const next = nextCursor(body);
    if (!next) return { items, pages: page };
    if (next === after) throw new MetaError("Meta sent the same page twice; nothing was saved.", 0);
    after = next;
  }
  throw new MetaError("Meta kept sending more pages; stopped to be safe and saved nothing.", 0);
}

/** from..to in chunks of CHUNK_DAYS days. */
export function chunkDays(from: string, to: string, size = CHUNK_DAYS): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let d = from; d <= to; d = addDays(d, size)) { const end = addDays(d, size - 1); out.push({ from: d, to: end < to ? end : to }); }
  return out;
}

/** Every page of every chunk (CHUNKS_AT_ONCE chunks at a time). Any failure anywhere fails the whole thing. */
async function allChunks<T>(get: MetaGet, from: string, to: string, first: (c: { from: string; to: string }, after?: string) => MetaRequest, parse: (body: unknown, c: { from: string; to: string }) => T[]) {
  const chunks = chunkDays(from, to), items: T[] = [];
  let pages = 0;
  for (let i = 0; i < chunks.length; i += CHUNKS_AT_ONCE) {
    const got = await Promise.all(chunks.slice(i, i + CHUNKS_AT_ONCE).map((c) => allPages(get, (after) => first(c, after), (b) => parse(b, c))));
    for (const g of got) { items.push(...g.items); pages += g.pages; }
  }
  return { items, pages };
}

/**
 * Pulls the window for the picked account, as ARIZONA days built from Meta's hourly figures. Throws on anything
 * doubtful, so the caller saves nothing:
 *  - no account picked, or the token can't see the picked account (never falls back to another one);
 *  - the account isn't in US dollars (reports are in dollars; no conversion is guessed);
 *  - the account's zone is missing, unknown, or not a whole number of hours from Arizona;
 *  - any page of any request fails, a reply is malformed, or paging doesn't finish within MAX_PAGES.
 * The window is the last `days` whole ARIZONA days (ending yesterday in Arizona). The ad account's days asked for run
 * from the day before the window to the day after it, but never past yesterday on Meta's clock (a day still running is
 * never used); an Arizona day that needs hours from a day that wasn't asked for is "incomplete" and saves nothing.
 */
export async function pullMetaSpend(get: MetaGet, pickedId: string, now: Date, days = META_RESYNC_DAYS): Promise<MetaPull> {
  const id = normAdAccountId(pickedId);
  if (!id) throw new MetaError("Pick which Meta ad account to read in Settings → Integrations.", 0);
  const visible = await fetchAccounts(get);
  if (!visible.some((a) => a.id === id)) throw new MetaError(`The token can't see ad account ${id}. Nothing was read. Check the system user's assigned ad accounts.`, 0);
  const account = parseAccount(await call(get, accountRequest(id)));
  if (!account || account.id !== id) throw new MetaError("Meta answered for a different ad account; nothing was saved.", 0);
  if (account.currency !== "USD") throw new MetaError(`This ad account is in ${account.currency ?? "an unknown currency"}; RyzeOS reports are in US dollars, so nothing was saved.`, 0);
  if (!account.timeZone || !validZone(account.timeZone)) throw new MetaError("Meta didn't say which time zone this ad account uses, so its days can't be lined up; nothing was saved.", 0);
  const tz = account.timeZone, cur = account.currency;
  const { from, to } = metaSyncWindow(now, ARIZONA, days);
  const lastDone = addDays(dayIn(now, tz), -1);
  const pulledFrom = addDays(from, -1), pulledTo = addDays(to, 1) < lastDone ? addDays(to, 1) : lastDone;
  // Every hour is placed before anything is read, so a zone that can't be placed fails before any insights call.
  const { hourDay, sources, unplaceable } = arizonaMap(addDays(from, -2), addDays(to, 2), tz);
  if (pulledFrom > pulledTo) throw new MetaError("No whole days to read yet on the ad account's clock; nothing was saved.", 0);
  const tot = await allChunks(get, pulledFrom, pulledTo, (c, after) => accountTotalsRequest(id, c.from, c.to, after), (b, c) => [...parseAccountTotals(b, c, cur, strictDollars)]);
  const totals = new Map<string, number>();
  for (const [d, v] of tot.items) { if (totals.has(d)) throw new MetaError("Meta sent the account total for one day twice; nothing was saved.", 0); totals.set(d, Math.round(v * 100)); }
  const acctH = await allChunks(get, pulledFrom, pulledTo, (c, after) => hourlyRequest(id, c.from, c.to, "account", after), (b, c) => parseHourly(b, c, cur, "account"));
  const campH = await allChunks(get, pulledFrom, pulledTo, (c, after) => hourlyRequest(id, c.from, c.to, "campaign", after), (b, c) => parseHourly(b, c, cur, "campaign"));
  const pulledDays: string[] = [];
  for (let d = pulledFrom; d <= pulledTo; d = addDays(d, 1)) pulledDays.push(d);
  const accountChecks = checkAccountDays(pulledDays, acctH.items, campH.items, totals, unplaceable);
  const checks = arizonaDayChecks({ from, to }, sources, accountChecks, hourDay, acctH.items, campH.items);
  const rows = arizonaRows({ from, to }, checks, hourDay, campH.items);
  return { account, from, to, pulledFrom, pulledTo, rows, pages: tot.pages + acctH.pages + campH.pages, checks, accountChecks, dayBasis: DAY_BASIS };
}

const validZone = isValidZone;
