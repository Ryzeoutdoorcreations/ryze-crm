/**
 * Google Ads + Google Local Services (LSA) connection, reporting only (David, 2026-12-16; plan "Accurate cost per lead
 * from Meta and Google").
 *
 * The Owner presses "Connect Google Ads" in Settings > Integrations and signs in to Google once. Every night (and from
 * "Sync now") RyzeOS reads, for the last 30 days:
 *  - spend per campaign per day (AdSpendDay), split into "Google LSA" (pay-per-lead campaigns) and "Google Ads";
 *  - every LSA lead Google logged (LsaLead): call / message / booking, whether Ryze was charged, and whether Google
 *    credited it back. Each is matched to a RyzeOS customer by phone number.
 * The last 30 days are read again each night because Google keeps adjusting spend and LSA credits arrive within ~30 days.
 *
 * RyzeOS never changes anything in Google Ads: the only calls are customers:listAccessibleCustomers and
 * googleAds:search with SELECT queries (src/lib/google-ads-core.ts).
 *
 * Keys (Google Cloud OAuth client, type "Web application", Netlify env): GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET.
 * Optional: GOOGLE_ADS_DEVELOPER_TOKEN (Google is retiring these; sent only if set), GOOGLE_ADS_API_VERSION (default v26),
 * GOOGLE_ADS_REDIRECT_URI. Redirect URI: https://ryzeos.net/api/public/google-ads/callback.
 * The Google Ads API must be enabled, with Explorer access or higher, in the same Google Cloud project as the OAuth client.
 * Saved in Setting rows: googleads.tokens (refresh token encrypted), googleads.config (account picked), googleads.lastRun.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { integrationOn } from "./integration-switch";
import { addRange, completeDays, type DayRange } from "./ad-spend-core";
import {
  isValidZone,
  DEFAULT_API_VERSION, GOOGLE_ADS_SCOPE, LSA_SOURCE, assertReadOnlyQuery, authorizeUrl, customerQuery, googleAdsErrorMessage, lsaQuery,
  normCustomerId, parseLsaRows, parseSpendRows, phoneKey, spendQuery, syncWindow,
} from "./google-ads-core";

// GOOGLE_ADS_TEST_BASE points sign-in and API at a local stand-in for testing; never set it on Netlify.
const TEST_BASE = process.env.NODE_ENV !== "production" ? process.env.GOOGLE_ADS_TEST_BASE?.trim().replace(/\/$/, "") : "";
const TOKEN_URL = TEST_BASE ? `${TEST_BASE}/token` : "https://oauth2.googleapis.com/token";
const apiBase = () => `${TEST_BASE || "https://googleads.googleapis.com"}/${process.env.GOOGLE_ADS_API_VERSION?.trim() || DEFAULT_API_VERSION}`;

// ───────────── keys, settings ─────────────

const clientId = () => process.env.GOOGLE_ADS_CLIENT_ID?.trim() ?? "";
const clientSecret = () => process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() ?? "";
const developerToken = () => process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() ?? "";
export const adsKeysSet = () => !!clientId() && !!clientSecret();
const site = () => (process.env.URL || "https://ryzeos.net").replace(/\/$/, "");
/** Must be typed exactly like this under "Authorized redirect URIs" in the Google Cloud OAuth client. */
export const adsRedirectUri = () => process.env.GOOGLE_ADS_REDIRECT_URI?.trim() || `${site()}/api/public/google-ads/callback`;

type Tokens = { refreshTokenEnc: string; accessToken: string; accessExpires: number; googleEmail: string | null; accessible: string[]; connectedAt: string; connectedById: string };
/**
 * synced: the days (in the account's time zone) that a fully successful pull covered, spend AND LSA leads, merged into
 * ranges. Reports use Google's spend only for months with no gap in it. [] = start again (after a disconnect or a switch
 * to another account); missing = set up before this was tracked (reports fall back to the last fully good pull).
 */
/** timeZoneFrom "google": timeZone is customer.time_zone exactly as Google gave it on a pull (never a guess). */
export type AdsConfig = { customerId: string; loginCustomerId: string; accountName?: string; timeZone?: string; timeZoneFrom?: "google"; currency?: string; synced?: DayRange[] };
export type AdsRun = { at: string; ok: boolean; accountId?: string; error?: string | null; lsaError?: string | null; from?: string; to?: string; spendRows?: number; spendTotal?: number; lsaLeads?: number; matched?: number };

async function readJson<T>(key: string): Promise<T | null> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return null;
  try { return (typeof row.value === "string" ? JSON.parse(row.value) : row.value) as T; } catch { return null; }
}
async function writeJson(key: string, value: unknown, userId?: string | null) {
  const v = JSON.stringify(value);
  await db.setting.upsert({ where: { key }, update: { value: v, updatedById: userId ?? null }, create: { key, value: v, updatedById: userId ?? null } });
}
const getTokens = () => readJson<Tokens>("googleads.tokens");
export async function getAdsConfig(): Promise<AdsConfig> { return { customerId: "", loginCustomerId: "", ...((await readJson<Partial<AdsConfig>>("googleads.config")) ?? {}) }; }
export const getAdsLastRun = () => readJson<AdsRun>("googleads.lastRun");
export async function adsConnected() { return !!(await getTokens())?.refreshTokenEnc; }
export const adsReady = async () => adsKeysSet() && (await integrationOn("googleads")) && (await adsConnected());

// ───────────── encryption of the saved sign-in ─────────────

const cipherKey = () => createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:google-ads`).digest();
function encrypt(v: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const body = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
function decrypt(v: string): string | null {
  try {
    const [iv, tag, body] = v.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", cipherKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch { return null; }
}

// ───────────── sign in with Google (OAuth 2) ─────────────

export const adsAuthorizeUrl = (state: string, loginHint?: string) => authorizeUrl({ clientId: clientId(), redirectUri: adsRedirectUri(), state, loginHint });

type TokenReply = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string; error_description?: string };
async function tokenCall(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const j = (await res.json().catch(() => ({}))) as TokenReply;
  if (!res.ok || !j.access_token) {
    throw new Error(j.error === "invalid_grant" ? "The Google sign-in expired or was removed. Press Connect Google Ads again."
      : j.error === "invalid_client" ? "Google didn't accept GOOGLE_ADS_CLIENT_ID / GOOGLE_ADS_CLIENT_SECRET. Check both in Netlify."
      : `Google said: ${j.error_description || j.error || res.status}`);
  }
  return j;
}

/** The callback: trade Google's one-time code for a long-lasting sign-in, then list the ad accounts it can see. */
export async function adsFinishConnect(code: string, userId: string) {
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: adsRedirectUri() });
  if (!(t.scope ?? "").split(" ").includes(GOOGLE_ADS_SCOPE)) throw new Error("Google didn't give RyzeOS access to Google Ads. Press Connect Google Ads again and allow it.");
  const old = await getTokens();
  const refresh = t.refresh_token ?? (old ? decrypt(old.refreshTokenEnc) : null);
  if (!refresh) throw new Error("Google didn't send a long-term sign-in. Press Connect Google Ads again.");
  let googleEmail: string | null = null;
  try { googleEmail = (JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email ?? null; } catch { /* no email, fine */ }
  const tokens: Tokens = { refreshTokenEnc: encrypt(refresh), accessToken: t.access_token!, accessExpires: Date.now() + ((t.expires_in ?? 3600) - 60) * 1000,
    googleEmail, accessible: [], connectedAt: new Date().toISOString(), connectedById: userId };
  await writeJson("googleads.tokens", tokens, userId);
  try {
    tokens.accessible = await listAccessibleCustomers();
    await writeJson("googleads.tokens", tokens, userId);
    // Only one ad account: pick it, so the first sync can run straight away.
    const cfg = await getAdsConfig();
    if (!cfg.customerId && tokens.accessible.length === 1) await writeJson("googleads.config", { ...cfg, customerId: tokens.accessible[0] }, userId);
  } catch (e) {
    return { googleEmail, accessible: [] as string[], listError: (e as Error).message };
  }
  return { googleEmail, accessible: tokens.accessible, listError: null as string | null };
}

/** Disconnect: cancel the sign-in at Google and forget it. The spend and leads already pulled stay. */
export async function adsDisconnect() {
  const t = await getTokens();
  const refresh = t ? decrypt(t.refreshTokenEnc) : null;
  if (refresh && !TEST_BASE) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST", cache: "no-store" }).catch(() => null);
  await db.setting.deleteMany({ where: { key: "googleads.tokens" } });
  // Nothing is pulled while disconnected, so synced days start again from the next pull after reconnecting.
  const cfg = await getAdsConfig();
  if (cfg.customerId) await writeJson("googleads.config", { ...cfg, synced: [] });
}

export async function saveAdsAccount(customerId: string, loginCustomerId: string, userId: string) {
  const cfg = await getAdsConfig();
  const id = normCustomerId(customerId), mgr = normCustomerId(loginCustomerId);
  // A different ad account: its name and time zone are read again on the next sync.
  const next: AdsConfig = id === cfg.customerId ? { ...cfg, loginCustomerId: mgr } : { customerId: id, loginCustomerId: mgr, synced: [] };
  await writeJson("googleads.config", next, userId);
  return next;
}

let refreshing: Promise<string> | null = null;
async function accessToken(): Promise<string> {
  const t = await getTokens();
  if (!t?.refreshTokenEnc) throw new Error("Google Ads isn't connected. Press Connect Google Ads in Settings → Integrations.");
  if (t.accessToken && t.accessExpires > Date.now()) return t.accessToken;
  refreshing ??= (async () => {
    try {
      const refresh = decrypt(t.refreshTokenEnc);
      if (!refresh) throw new Error("The saved Google sign-in can't be read (AUTH_SECRET changed?). Press Connect Google Ads again.");
      const n = await tokenCall({ grant_type: "refresh_token", refresh_token: refresh });
      await writeJson("googleads.tokens", { ...t, accessToken: n.access_token, accessExpires: Date.now() + ((n.expires_in ?? 3600) - 60) * 1000,
        ...(n.refresh_token ? { refreshTokenEnc: encrypt(n.refresh_token) } : {}) }, t.connectedById);
      return n.access_token!;
    } finally { refreshing = null; }
  })();
  return refreshing;
}

// ───────────── Google Ads API (read only) ─────────────

export class AdsError extends Error { constructor(msg: string, public status: number, public detail: string) { super(msg); } }

async function headers(loginCustomerId?: string) {
  return {
    Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json",
    ...(developerToken() ? { "developer-token": developerToken() } : {}),
    ...(loginCustomerId ? { "login-customer-id": loginCustomerId } : {}),
  };
}

/** The ad accounts the connected Google login can open directly (10-digit IDs). */
export async function listAccessibleCustomers(): Promise<string[]> {
  const res = await fetch(`${apiBase()}/customers:listAccessibleCustomers`, { headers: await headers(), cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { resourceNames?: string[] };
  if (!res.ok) throw new AdsError(googleAdsErrorMessage(res.status, j), res.status, JSON.stringify(j).slice(0, 500));
  return (j.resourceNames ?? []).map((r) => normCustomerId(r.split("/").pop())).filter(Boolean);
}

/** googleAds:search with a SELECT query, all pages. */
export async function adsSearch(customerId: string, query: string, loginCustomerId?: string): Promise<unknown[]> {
  assertReadOnlyQuery(query);
  const rows: unknown[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await fetch(`${apiBase()}/customers/${customerId}/googleAds:search`, {
      method: "POST", headers: await headers(loginCustomerId), cache: "no-store", body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
    });
    const j = (await res.json().catch(() => ({}))) as { results?: unknown[]; nextPageToken?: string };
    if (!res.ok) throw new AdsError(googleAdsErrorMessage(res.status, j), res.status, JSON.stringify(j).slice(0, 500));
    rows.push(...(j.results ?? []));
    if (!j.nextPageToken) break;
    pageToken = j.nextPageToken;
  }
  return rows;
}

// ───────────── nightly pull ─────────────

/** LSA lead → RyzeOS customer with the same phone number (last 10 digits). */
/** RyzeOS customers whose phone or second phone has these last 10 digits. */
export async function customersWithPhone(key: string) {
  if (!key) return [];
  const cands = await db.customer.findMany({ where: { OR: [{ phone: { contains: key.slice(-4) } }, { phone2: { contains: key.slice(-4) } }] }, select: { id: true, phone: true, phone2: true }, take: 2000 });
  return cands.filter((c) => phoneKey(c.phone) === key || phoneKey(c.phone2) === key).map((c) => c.id);
}

async function matchCustomer(phone: string | null) {
  const key = phoneKey(phone);
  if (!key) return null;
  const ids = await customersWithPhone(key);
  // Two customers with the same number (spouses, duplicates): don't pick one. The report lists the lead with why.
  return ids.length === 1 ? ids[0] : null;
}

/** Pulls the last 30 days of spend and LSA leads. Never throws: the outcome is saved in googleads.lastRun and returned. */
export async function syncGoogleAds(now = new Date()): Promise<AdsRun> {
  const run: AdsRun = { at: now.toISOString(), ok: false };
  const done = async (r: AdsRun) => { await writeJson("googleads.lastRun", r); return r; };
  if (!adsKeysSet()) return { ...run, error: "Keys not set" };
  if (!(await integrationOn("googleads"))) return { ...run, error: "Switched off" };
  if (!(await adsConnected())) return { ...run, error: "Not connected" };
  const cfg = await getAdsConfig();
  if (!cfg.customerId) return done({ ...run, error: "Pick which Google Ads account to read in Settings → Integrations." });
  const mgr = cfg.loginCustomerId || undefined;
  run.accountId = cfg.customerId;
  try {
    // The account's own name and time zone: Google's dates and lead times are in it.
    const info = (await adsSearch(cfg.customerId, customerQuery(), mgr))[0] as { customer?: { descriptiveName?: string; timeZone?: string; currencyCode?: string } } | undefined;
    // Google gives dates and lead times in the account's own zone. No zone, or one RyzeOS doesn't know: pull nothing
    // (no guessing), and say why. One rule, used everywhere.
    const tz = info?.customer?.timeZone;
    if (!isValidZone(tz)) {
      await writeJson("googleads.config", { ...cfg, timeZone: undefined, timeZoneFrom: undefined });
      return done({ ...run, error: tz ? `Google gave the account time zone "${tz}", which RyzeOS doesn't recognise, so nothing was pulled.` : "Google didn't give the account's time zone, so nothing was pulled." });
    }
    await writeJson("googleads.config", { ...cfg, accountName: info!.customer!.descriptiveName ?? cfg.accountName, timeZone: tz, timeZoneFrom: "google", currency: info!.customer!.currencyCode ?? cfg.currency });
    const { from, to } = syncWindow(now, tz);

    // LSA leads first, so campaigns that produce LSA leads are counted as "Google LSA" spend.
    let lsaError: string | null = null, lsaLeads = 0, matched = 0;
    try {
      const leads = parseLsaRows(await adsSearch(cfg.customerId, lsaQuery(from), mgr), tz);
      for (const l of leads) {
        const customerId = await matchCustomer(l.phone);
        if (customerId) matched++;
        const data = { ...l, accountId: cfg.customerId, customerId, syncedAt: now };
        await db.lsaLead.upsert({ where: { googleId: l.googleId }, update: data, create: data });
      }
      lsaLeads = leads.length;
    } catch (e) { lsaError = (e as Error).message; }

    const lsaCampaigns = new Set((await db.lsaLead.findMany({ where: { accountId: cfg.customerId, campaignId: { not: null } }, distinct: ["campaignId"], select: { campaignId: true } }))
      .map((r) => r.campaignId!));
    const spend = parseSpendRows(await adsSearch(cfg.customerId, spendQuery(from, to), mgr), lsaCampaigns);
    // Replace the whole window, so a day Google later zeroes out (refunded, or a campaign removed) doesn't linger.
    await db.$transaction([
      db.adSpendDay.deleteMany({ where: { platform: "google_ads", accountId: cfg.customerId, date: { gte: from, lte: to } } }),
      db.adSpendDay.createMany({ data: spend.map((r) => ({ ...r, platform: "google_ads", accountId: cfg.customerId, syncedAt: now })) }),
    ]);
    const spendTotal = Math.round(spend.reduce((a, r) => a + r.cost, 0) * 100) / 100;
    // Remember which days are fully synced, so reports know which months to take from Google instead of the typed box.
    // Only when the LSA pull worked too: otherwise LSA leads (and the LSA average) for these days may be missing.
    const latest = await getAdsConfig();
    const complete = completeDays({ from, to });
    if (!lsaError && complete && latest.customerId === cfg.customerId) await writeJson("googleads.config", { ...latest, synced: addRange(latest.synced, complete) });
    return done({ ...run, ok: true, from, to, spendRows: spend.length, spendTotal, lsaLeads, matched, lsaError });
  } catch (e) {
    return done({ ...run, error: (e as Error).message });
  }
}

// ───────────── Settings > Integrations card ─────────────

export async function adsStatus() {
  const [tokens, config, lastRun] = await Promise.all([getTokens(), getAdsConfig(), getAdsLastRun()]);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [bySource, lsa] = config.customerId
    ? await Promise.all([
      db.adSpendDay.groupBy({ by: ["sourceName"], where: { platform: "google_ads", accountId: config.customerId, date: { gte: since } }, _sum: { cost: true, clicks: true } }),
      db.lsaLead.findMany({ where: { accountId: config.customerId, receivedAt: { gte: new Date(`${since}T00:00:00Z`) } }, select: { charged: true, creditState: true, customerId: true } }),
    ])
    : [[], []];
  return {
    keys: { GOOGLE_ADS_CLIENT_ID: !!clientId(), GOOGLE_ADS_CLIENT_SECRET: !!clientSecret(), GOOGLE_ADS_DEVELOPER_TOKEN: !!developerToken() },
    connected: !!tokens?.refreshTokenEnc, googleEmail: tokens?.googleEmail ?? null, accessible: tokens?.accessible ?? [], connectedAt: tokens?.connectedAt ?? null,
    config, lastRun,
    spend: bySource.map((r) => ({ source: r.sourceName, cost: Number(r._sum.cost ?? 0), clicks: r._sum.clicks ?? 0 })).sort((a, b) => (a.source === LSA_SOURCE ? -1 : b.source === LSA_SOURCE ? 1 : 0)),
    lsa: {
      total: lsa.length, charged: lsa.filter((l) => l.charged).length, credited: lsa.filter((l) => l.creditState === "CREDITED").length,
      pending: lsa.filter((l) => l.creditState === "PENDING").length, matched: lsa.filter((l) => l.customerId).length,
    },
  };
}
