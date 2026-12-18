/**
 * Google Ads + LSA connection: the parts with no database or network (queries, parsing, dates, messages), so they can be
 * tested on their own (tests/google-ads.test.ts). The connection itself is src/lib/google-ads.ts.
 *
 * Reporting only: RyzeOS reads from Google Ads and never changes anything there. The only calls it makes are
 * customers:listAccessibleCustomers and googleAds:search with a SELECT query; assertReadOnlyQuery guards the second.
 */

export const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
/** Default Google Ads API version (GOOGLE_ADS_API_VERSION overrides it). */
export const DEFAULT_API_VERSION = "v26";
/** Days pulled again every night: Google keeps adjusting recent spend, and LSA credits come within about 30 days. */
export const RESYNC_DAYS = 30;

export const LSA_SOURCE = "Google LSA";
export const ADS_SOURCE = "Google Ads";

/** "123-456-7890" or "1234567890" → "1234567890"; anything that isn't 10 digits → "". */
export function normCustomerId(v: string | null | undefined) {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length === 10 ? d : "";
}
/** 1234567890 → 123-456-7890, the way Google Ads shows it. */
export const showCustomerId = (id: string) => (id.length === 10 ? `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}` : id);

/** Only SELECT queries ever go to Google (GAQL has no write statements, but this keeps it that way on purpose). */
export function assertReadOnlyQuery(q: string) {
  if (!/^\s*SELECT\s/i.test(q)) throw new Error("RyzeOS only reads from Google Ads (SELECT queries).");
  return q;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export const customerQuery = () => "SELECT customer.id, customer.descriptive_name, customer.time_zone, customer.currency_code, customer.manager FROM customer";

/** Spend per campaign per day. Days with no spend are left out. */
export function spendQuery(from: string, to: string) {
  if (!isDay(from) || !isDay(to)) throw new Error("Dates must be YYYY-MM-DD");
  return "SELECT segments.date, campaign.id, campaign.name, campaign.advertising_channel_type, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions"
    + ` FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.cost_micros > 0`;
}

/** Every LSA lead that came in on or after `from` (account time zone), with whether it was charged and credited. */
export function lsaQuery(from: string) {
  if (!isDay(from)) throw new Error("Date must be YYYY-MM-DD");
  return "SELECT local_services_lead.id, local_services_lead.lead_type, local_services_lead.lead_status, local_services_lead.lead_charged,"
    + " local_services_lead.creation_date_time, local_services_lead.credit_details.credit_state, local_services_lead.credit_details.credit_state_last_update_date_time,"
    + " local_services_lead.contact_details, local_services_lead.category_id, local_services_lead.service_id, local_services_lead.campaign"
    + ` FROM local_services_lead WHERE local_services_lead.creation_date_time >= '${from} 00:00:00'`;
}

/** Google sends int64 numbers as strings and money in millionths. */
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
export const microsToDollars = (v: unknown) => Math.round(num(v) / 10_000) / 100;

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const s = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));

export type SpendRow = { date: string; campaignId: string; campaignName: string; channel: string | null; sourceName: string; cost: number; clicks: number; impressions: number; conversions: number };

/**
 * googleAds:search rows → spend rows. A campaign is "Google LSA" when Google calls it LOCAL_SERVICES, or when it
 * produced LSA leads (Google is moving LSA into Performance Max pay-per-lead campaigns, which look like PERFORMANCE_MAX).
 */
export function parseSpendRows(results: unknown[], lsaCampaignIds: Set<string>): SpendRow[] {
  const out: SpendRow[] = [];
  for (const r of results) {
    const seg = o(o(r).segments), c = o(o(r).campaign), m = o(o(r).metrics);
    const date = s(seg.date), campaignId = s(c.id);
    if (!date || !campaignId) continue;
    const channel = s(c.advertisingChannelType);
    out.push({
      date, campaignId, campaignName: s(c.name) ?? `Campaign ${campaignId}`, channel,
      sourceName: channel === "LOCAL_SERVICES" || lsaCampaignIds.has(campaignId) ? LSA_SOURCE : ADS_SOURCE,
      cost: microsToDollars(m.costMicros), clicks: Math.round(num(m.clicks)), impressions: Math.round(num(m.impressions)),
      conversions: Math.round(num(m.conversions) * 100) / 100,
    });
  }
  return out;
}

export type LsaRow = { googleId: string; campaignId: string | null; leadType: string | null; leadStatus: string | null; charged: boolean; creditState: string | null;
  creditUpdatedAt: Date | null; receivedAt: Date; name: string | null; phone: string | null; email: string | null; categoryId: string | null; serviceId: string | null };

/** "customers/123/campaigns/456" → "456" */
export const idFromResource = (v: unknown) => s(v)?.split("/").pop() ?? null;

export function parseLsaRows(results: unknown[], timeZone: string): LsaRow[] {
  const out: LsaRow[] = [];
  for (const r of results) {
    const l = o(o(r).localServicesLead);
    const googleId = s(l.id), created = s(l.creationDateTime);
    if (!googleId || !created) continue;
    const credit = o(l.creditDetails), contact = o(l.contactDetails);
    const credited = s(credit.creditState);
    out.push({
      googleId, campaignId: idFromResource(l.campaign), leadType: s(l.leadType), leadStatus: s(l.leadStatus), charged: l.leadCharged === true,
      creditState: credited === "UNSPECIFIED" || credited === "UNKNOWN" ? null : credited,
      creditUpdatedAt: s(credit.creditStateLastUpdateDateTime) ? localToUtc(String(credit.creditStateLastUpdateDateTime), timeZone) : null,
      receivedAt: localToUtc(created, timeZone),
      name: s(contact.consumerName), phone: s(contact.phoneNumber), email: s(contact.email),
      categoryId: s(l.categoryId), serviceId: s(l.serviceId),
    });
  }
  return out;
}

/** Last 10 digits of a phone number, for matching an LSA lead to a RyzeOS customer. */
export function phoneKey(v: string | null | undefined) {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
}

/** Report days are always Arizona days (no daylight saving). */
export const ARIZONA = "America/Phoenix";

/** A real IANA time zone ID this runtime knows. The one rule for zones: anything else is invalid, never guessed. */
export function isValidZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
function needZone(tz: string) {
  if (!isValidZone(tz)) throw new Error(`Unknown time zone "${tz}"`);
  return tz;
}

/**
 * True only when the zone keeps exactly Arizona's clock (UTC-7) at every half hour from the day before `fromDay` to
 * the day after `toDay`. A zone with daylight saving fails as soon as its offset differs; an invalid zone fails.
 */
export function zoneMatchesArizona(tz: unknown, fromDay: string, toDay: string) {
  if (!isValidZone(tz)) return false;
  if (tz === ARIZONA) return true;
  const start = Date.parse(`${fromDay}T00:00:00-07:00`) - 86_400_000, end = Date.parse(`${toDay}T00:00:00-07:00`) + 2 * 86_400_000;
  if (!(start < end)) return false;
  for (let t = start; t <= end; t += 1_800_000) if (zoneOffsetMinutes(new Date(t), tz) !== -420) return false;
  return true;
}

/** Minutes the zone is ahead of UTC at that moment (Arizona: -420). */
export function zoneOffsetMinutes(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(at).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** Google's "2026-12-16 14:05:09" (or with ".123" / "T") in the account's time zone → the real moment. */
export function localToUtc(v: string, timeZone: string) {
  const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(v);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  const tz = needZone(timeZone);
  const first = guess - zoneOffsetMinutes(new Date(guess), tz) * 60_000;
  // Second pass so a daylight-saving change between the guess and the answer lands on the right side.
  return new Date(guess - zoneOffsetMinutes(new Date(first), tz) * 60_000);
}

/** YYYY-MM-DD for "today" in a time zone. */
export function dayIn(at: Date, timeZone: string) {
  const tz = needZone(timeZone);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The window pulled each night: the last RESYNC_DAYS days up to today, in the account's time zone. */
export function syncWindow(now: Date, timeZone: string, days = RESYNC_DAYS) {
  const to = dayIn(now, timeZone);
  const fromDate = new Date(Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - (days - 1) * 86_400_000);
  return { from: fromDate.toISOString().slice(0, 10), to };
}

/** The Google sign-in link the Owner is sent to. Offline access so RyzeOS can pull every night without them. */
export function authorizeUrl(o: { clientId: string; redirectUri: string; state: string; loginHint?: string }) {
  const q = new URLSearchParams({
    client_id: o.clientId, redirect_uri: o.redirectUri, response_type: "code", access_type: "offline", prompt: "consent",
    scope: GOOGLE_ADS_SCOPE, state: o.state, ...(o.loginHint ? { login_hint: o.loginHint } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Turns a Google Ads API error into a sentence the Owner can act on. */
export function googleAdsErrorMessage(status: number, body: unknown): string {
  const text = JSON.stringify(body ?? {});
  const has = (k: string) => text.includes(k);
  if (has("CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION") || has("DEVELOPER_TOKEN_NOT_APPROVED"))
    return "Google says the Google Cloud project isn't approved for real ad accounts yet. In Google Cloud → Google Ads API overview, apply for Explorer access (usually approved right away), then press Sync now.";
  if (has("SERVICE_DISABLED") || has("has not been used in project") || has("accessNotConfigured"))
    return "The Google Ads API isn't turned on in the Google Cloud project that owns the sign-in keys. Google Cloud → APIs & Services → Library → Google Ads API → Enable.";
  if (has("USER_PERMISSION_DENIED")) return "The Google account that connected can't see this ad account. Pick another account below, or connect with a Google login that has access (and set the manager account ID if access comes through one).";
  if (has("CUSTOMER_NOT_ENABLED") || has("CUSTOMER_NOT_FOUND")) return "Google says that ad account isn't active or doesn't exist. Check the customer ID below.";
  if (has("invalid_grant") || status === 401) return "The Google sign-in expired or was removed. Press Connect Google Ads again.";
  if (has("PROHIBITED_RESOURCE_TYPE_IN_SELECT_CLAUSE") || has("UNRECOGNIZED_FIELD")) return "Google didn't accept the report RyzeOS asked for (the Google Ads API version may have changed). Tell Claude the exact message below.";
  if (has("RESOURCE_EXHAUSTED") || status === 429) return "Google says too many requests today. It tries again tomorrow night by itself.";
  const msg = o(o(body).error).message;
  return `Google Ads said: ${typeof msg === "string" && msg ? msg : `error ${status}`}`;
}
