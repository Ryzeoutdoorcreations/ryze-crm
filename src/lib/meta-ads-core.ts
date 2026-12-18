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
 */

import { addRange, campaignKey, campaignMatches, daysCovered, floor2, type DayRange } from "./ad-spend-core";
import { isValidZone, zoneMatchesArizona } from "./google-ads-core";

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
/** Meta's insights page size, and a hard stop on pages so a looping cursor can't run forever. */
export const PAGE_LIMIT = 500;
export const MAX_PAGES = 40;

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
 * Spend per campaign per day for from..to (account time zone, both included).
 * Meta's Insights: time_increment defaults to all_days (one row for the whole range); an integer N asks for N-day slices,
 * so "1" = one row per campaign per day; it is ignored when time_ranges (plural) is sent, so only time_range (singular)
 * is used here, never time_ranges or date_preset. parseInsights() rejects any row that isn't exactly one day, so if Meta
 * ever answered with all_days or longer slices, nothing would be saved.
 *  Days with no row for a campaign are not assumed to be $0: see accountTotalsRequest and confirmDays.
 */
export function insightsRequest(id: string, from: string, to: string, after?: string, level: "campaign" | "account" = "campaign"): MetaRequest {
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
      ...(after ? { after } : {}),
    },
  };
}

/**
 * The account's own total spend per day for the same days (level=account). Used only to CONFIRM days: a day counts as
 * synced only when Meta returned an account-level row for it and the campaign rows add up to it. RyzeOS doesn't assume
 * anything about days Meta returns no row for (Meta's docs don't say whether a no-spend day gets a row), so those days
 * stay unconfirmed and reports keep using the typed spend for their month.
 */
export const accountTotalsRequest = (id: string, from: string, to: string, after?: string) => insightsRequest(id, from, to, after, "account");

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

/**
 * Insights rows → spend rows. Strict: a row that isn't one campaign on one day inside the window, or whose spend isn't a
 * number, or whose currency isn't the account's, throws, so a bad reply never saves half a day.
 * Rows with $0 spend are dropped.
 */
export function parseInsights(reply: unknown, window: { from: string; to: string }, currency: string): MetaSpendRow[] {
  const data = o(reply).data;
  if (!Array.isArray(data)) throw new Error("Meta's spend reply had no data list.");
  const out: MetaSpendRow[] = [];
  for (const r of data) {
    const x = o(r);
    const date = s(x.date_start), stop = s(x.date_stop), campaignId = s(x.campaign_id);
    if (!date || !isDay(date) || date !== stop) throw new Error("Meta sent a spend row that isn't for a single day.");
    if (date < window.from || date > window.to) throw new Error("Meta sent spend outside the days asked for.");
    if (!campaignId) throw new Error("Meta sent a spend row with no campaign.");
    const cur = s(x.account_currency);
    if (cur && cur !== currency) throw new Error(`Meta sent spend in ${cur}, but the account is in ${currency}.`);
    const spend = money(x.spend);
    if (spend === null) throw new Error("Meta sent a spend row with no spend amount, or one that isn't a plain number; nothing was saved.");
    if (spend === 0) continue;
    const clicks = num(x.clicks), impressions = num(x.impressions);
    out.push({
      date, campaignId, campaignName: s(x.campaign_name) ?? `Campaign ${campaignId}`, channel: s(x.objective), sourceName: META_SOURCE,
      cost: Math.round(spend * 100) / 100, clicks: Number.isNaN(clicks) ? 0 : Math.round(clicks), impressions: Number.isNaN(impressions) ? 0 : Math.round(impressions), conversions: 0,
    });
  }
  return out;
}

/** level=account rows → day → total spend. Same strictness as parseInsights; a day listed twice throws. */
export function parseAccountTotals(reply: unknown, window: { from: string; to: string }, currency: string): Map<string, number> {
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
    const spend = money(x.spend);
    if (spend === null) throw new Error("Meta sent an account total with no spend amount; nothing was saved.");
    if (out.has(date)) throw new Error("Meta sent the account total for one day twice; nothing was saved.");
    out.set(date, spend);
  }
  return out;
}

export type DayCheck = { day: string; status: "confirmed" | "no_total" | "mismatch"; accountTotal: number | null; campaignSum: number };

/**
 * Which days of the window count as synced. A day is confirmed only when Meta returned the account's own total for it
 * and the campaign rows add up to that total (to the cent). A $0 day is confirmed only if Meta returned an account row
 * saying $0. Days with no account row ("no_total") or a different sum ("mismatch", e.g. a campaign missing from the
 * campaign rows) are NOT confirmed: their rows are saved, but reports don't use Meta for their month.
 */
export function confirmDays(window: { from: string; to: string }, rows: MetaSpendRow[], totals: Map<string, number>): DayCheck[] {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.date, Math.round(((sums.get(r.date) ?? 0) + r.cost) * 100) / 100);
  const out: DayCheck[] = [];
  for (let d = window.from; d <= window.to; d = addDays(d, 1)) {
    const total = totals.has(d) ? totals.get(d)! : null, sum = sums.get(d) ?? 0;
    out.push({ day: d, campaignSum: sum, accountTotal: total, status: total === null ? "no_total" : Math.round(total * 100) === Math.round(sum * 100) ? "confirmed" : "mismatch" });
  }
  return out;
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

/** One row per campaign per day: Meta shouldn't send duplicates, but if it does the run fails rather than double counting. */
export function assertNoDuplicates(rows: MetaSpendRow[]) {
  const seen = new Set<string>();
  for (const r of rows) {
    const k = `${r.date}\u0000${r.campaignId}`;
    if (seen.has(k)) throw new Error("Meta sent the same campaign and day twice; nothing was saved.");
    seen.add(k);
  }
  return rows;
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
 * Days pulled on a run: the last META_RESYNC_DAYS whole days, ending YESTERDAY in the account's time zone. Today is left
 * out because its spend is still growing, so it is never marked as synced.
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

export type MetaPull = { account: MetaAccount; from: string; to: string; rows: MetaSpendRow[]; pages: number; checks: DayCheck[] };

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

/**
 * Pulls the window for the picked account. Throws on anything doubtful, so the caller saves nothing:
 *  - no account picked, or the token can't see the picked account (never falls back to another one);
 *  - the account isn't in US dollars (reports are in dollars; no conversion is guessed);
 *  - any page fails, or paging doesn't finish within MAX_PAGES.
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
  const { from, to } = metaSyncWindow(now, account.timeZone, days);
  const camp = await allPages(get, (after) => insightsRequest(id, from, to, after), (b) => parseInsights(b, { from, to }, account.currency!));
  const rows = assertNoDuplicates(camp.items);
  const tot = await allPages(get, (after) => accountTotalsRequest(id, from, to, after), (b) => [...parseAccountTotals(b, { from, to }, account.currency!)]);
  const totals = new Map<string, number>();
  for (const [d, v] of tot.items) { if (totals.has(d)) throw new MetaError("Meta sent the account total for one day twice; nothing was saved.", 0); totals.set(d, v); }
  return { account, from, to, rows, pages: camp.pages + tot.pages, checks: confirmDays({ from, to }, rows, totals) };
}

const validZone = isValidZone;
