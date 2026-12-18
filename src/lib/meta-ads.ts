/**
 * Meta (Facebook / Instagram) ad spend → AdSpendDay, reporting only (review branch, David 2026-12-17).
 *
 * OFF unless all of these hold: META_ADS_SYNC_ENABLED=true, META_ADS_ACCESS_TOKEN set, the "metaads" integration switch
 * on, and an ad account picked by the Owner. There is no schedule; the only way to run it is the Owner's "Sync now".
 *
 * The token: a Meta system user token with ONLY ads_read, from the existing RyzeOS Meta app, stored ONLY as the Netlify
 * environment variable META_ADS_ACCESS_TOKEN (secret, Functions scope). RyzeOS never saves it in the database, never
 * shows it, never logs it, never sends it anywhere but graph.facebook.com in an Authorization header. It is NOT the
 * Instagram token from Social → Connect (src/lib/instagram.ts) and never reads that one.
 *
 * Saved in Setting rows: metaads.config (picked account, its name/time zone/currency, synced day ranges) and
 * metaads.lastRun. Spend rows: AdSpendDay with platform "meta_ads" (no new table, no migration).
 */
import "server-only";
import { db } from "./db";
import { integrationOn } from "./integration-switch";
import {
  DAY_BASIS, META_PLATFORM, MetaError, metaFiguresStatus, parseGraphVersion, safeHeaderText, fetchAccounts, gaps, metaSyncWindow, nextCoverage, normAdAccountId, pullMetaSpend, requestUrl, scrubSecrets,
  type DayRange, type MetaAccount, type MetaGet,
} from "./meta-ads-core";
import { ARIZONA } from "./google-ads-core";

// META_ADS_TEST_BASE points the API at a local stand-in for testing; ignored in production. Never set it on Netlify.
const TEST_BASE = process.env.NODE_ENV !== "production" ? process.env.META_ADS_TEST_BASE?.trim().replace(/\/$/, "") : "";
/** The version RyzeOS asks Meta for, or the reason the override is refused (then nothing is called). */
export const metaGraphVersion = () => parseGraphVersion(process.env.META_GRAPH_API_VERSION);
const apiBase = (version: string) => TEST_BASE || `https://graph.facebook.com/${version}`;

const token = () => process.env.META_ADS_ACCESS_TOKEN?.trim() ?? "";
export const metaSyncEnabled = () => process.env.META_ADS_SYNC_ENABLED?.trim() === "true";
export const metaTokenSet = () => !!token();

export type MetaConfig = {
  accountId: string; accountName?: string | null; timeZone?: string | null; currency?: string | null; synced?: DayRange[]; pickedAt?: string; pickedById?: string;
  /** The RyzeOS lead source Meta spend belongs to, picked by the Owner. Not picked = Meta spend isn't used in reports. */
  leadSourceId?: string | null;
  /** When the last successful pull for this account saved (for "may still change" notes). */
  lastOkAt?: string;
  /** "meta" only when timeZone was saved by a successful pull (Meta's own answer for this account). Anything else =
   *  not confirmed: Reports don't use Meta figures until the next successful pull (metaZoneStatus). */
  timeZoneFrom?: "meta" | null;
  /** "arizona-hourly" = synced days are ARIZONA days built from Meta's hourly figures (David 2026-12-18). Anything else =
   *  older data saved on the ad account's own days: reports then keep the zone rule (metaZoneStatus), and the next pull
   *  starts coverage again from scratch so the two kinds of days are never mixed. */
  dayBasis?: typeof DAY_BASIS | null;
};
export type MetaRun = {
  at: string; ok: boolean; error?: string | null; accountId?: string; from?: string; to?: string; spendRows?: number; spendTotal?: number; pages?: number;
  /** Days of the window Meta's account total confirmed / didn't give a total for / didn't add up. */
  confirmed?: number; noTotal?: number; mismatch?: number;
  /** Arizona days that need hours from an ad-account day that isn't over yet on Meta's clock (not saved, not counted). */
  incomplete?: number;
  /** The ad account's days asked for (Meta's clock), and how many of them didn't check out (hours vs daily total, campaigns vs account). */
  pulledFrom?: string; pulledTo?: string; accountDaysBad?: number; dayBasis?: typeof DAY_BASIS;
  /** The API version asked for, the one Meta said answered (facebook-api-version), and any version warning header
   *  (x-ad-api-version-warning). Header text is cleaned and token-masked before it is saved. */
  requestedVersion?: string; servedVersion?: string | null; versionWarning?: string | null;
};

async function readJson<T>(key: string): Promise<T | null> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return null;
  try { return (typeof row.value === "string" ? JSON.parse(row.value) : row.value) as T; } catch { return null; }
}
async function writeJson(key: string, value: unknown, userId?: string | null) {
  const v = JSON.stringify(value);
  await db.setting.upsert({ where: { key }, update: { value: v, updatedById: userId ?? null }, create: { key, value: v, updatedById: userId ?? null } });
}
export async function getMetaConfig(): Promise<MetaConfig> { return { accountId: "", ...((await readJson<Partial<MetaConfig>>("metaads.config")) ?? {}) }; }
export const getMetaLastRun = () => readJson<MetaRun>("metaads.lastRun");

/** Masks the real token (and token-shaped text) in anything saved or shown. */
const scrub = (t: string) => scrubSecrets(t, [token()]);

/** Why it can't run right now, or null when it can. */
export async function metaBlocked(): Promise<string | null> {
  if (!metaSyncEnabled()) return "Off: META_ADS_SYNC_ENABLED isn't true.";
  if (!metaTokenSet()) return "META_ADS_ACCESS_TOKEN isn't set in Netlify.";
  const v = metaGraphVersion();
  if (!v.ok) return v.error;
  if (!(await integrationOn("metaads"))) return "Switched off.";
  return null;
}

/** GET to the Graph API. The token goes in the Authorization header, never the URL; errors come back scrubbed. */
const graphGet: MetaGet = async (req) => {
  const v = metaGraphVersion();
  if (!v.ok) throw new MetaError(v.error, 0);
  const res = await fetch(requestUrl(apiBase(v.version), req), { method: "GET", headers: { Authorization: `Bearer ${token()}` }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  // Meta's version headers, cleaned before anything can save or show them.
  return { status: res.status, body, requested: v.version,
    served: safeHeaderText(res.headers.get("facebook-api-version"), [token()]) || null,
    warning: safeHeaderText(res.headers.get("x-ad-api-version-warning"), [token()]) || null };
};

/** The ad accounts the token can see, for the Owner to pick from. Meta's own names; nothing guessed. */
export async function listMetaAdAccounts(): Promise<MetaAccount[]> {
  const blocked = await metaBlocked();
  if (blocked) throw new Error(blocked);
  try { return await fetchAccounts(graphGet); } catch (e) { throw new Error(scrub((e as Error).message)); }
}

/**
 * Saves the Owner's pick. It must be one the token can see right now. Picking a different account clears coverage, so
 * reports go back to typed spend until the new account has been synced in full.
 */
export async function saveMetaAccount(rawId: string, userId: string) {
  const id = normAdAccountId(rawId);
  if (!id) throw new Error("Pick an ad account from the list.");
  const acct = (await listMetaAdAccounts()).find((a) => a.id === id);
  if (!acct) throw new Error("The token can't see that ad account.");
  const cur = await getMetaConfig();
  // Same account but Meta now lists another time zone: earlier days were counted in the old zone, so coverage is cleared
  // and the zone is unconfirmed until the next successful pull.
  const next: MetaConfig = cur.accountId === id
    ? (cur.timeZone === acct.timeZone ? { ...cur, accountName: acct.name, currency: acct.currency }
      : { ...cur, accountName: acct.name, timeZone: acct.timeZone, timeZoneFrom: null, currency: acct.currency, synced: [], dayBasis: null })
    : { accountId: id, accountName: acct.name, timeZone: acct.timeZone, currency: acct.currency, synced: [], timeZoneFrom: null, dayBasis: null, pickedAt: new Date().toISOString(), pickedById: userId, leadSourceId: cur.leadSourceId ?? null };
  await writeJson("metaads.config", next, userId);
  return next;
}

/** The Owner's pick of which RyzeOS lead source Meta spend belongs to ("" = none: Meta spend not used in reports). */
export async function saveMetaLeadSource(leadSourceId: string, userId: string) {
  const id = leadSourceId.trim();
  if (id && !(await db.leadSource.findUnique({ where: { id }, select: { id: true } }))) throw new Error("That lead source doesn't exist.");
  const cur = await getMetaConfig();
  const next = { ...cur, leadSourceId: id || null };
  await writeJson("metaads.config", next, userId);
  return next;
}

// ───────────── one pull at a time ─────────────

const LOCK = "metaads.lock";
const LOCK_STALE_MS = 10 * 60_000;

/** Takes the pull lock (a Setting row). Returns its id, or null if another pull holds it (one older than 10 minutes is taken over). */
async function takeLock(now: Date): Promise<string | null> {
  const me = JSON.stringify({ id: `${now.getTime()}-${Math.random().toString(36).slice(2)}`, at: now.getTime() });
  try { await db.setting.create({ data: { key: LOCK, value: me } }); return me; }
  catch {
    const row = await db.setting.findUnique({ where: { key: LOCK } });
    const held = (() => { try { return JSON.parse(String(row?.value ?? "{}")) as { at?: number }; } catch { return {}; } })();
    if (row && Date.now() - (held.at ?? 0) < LOCK_STALE_MS) return null;
    // Stale: take it over only if nobody else did in the meantime.
    const r = await db.setting.updateMany({ where: { key: LOCK, value: { equals: row?.value ?? "" } }, data: { value: me } });
    return r.count === 1 ? me : null;
  }
}
async function dropLock(me: string) { await db.setting.deleteMany({ where: { key: LOCK, value: { equals: me } } }).catch(() => null); }

/**
 * Pulls the last 30 whole ARIZONA days for the picked account (from Meta's hourly figures). Never throws: the outcome is saved in metaads.lastRun.
 * All-or-nothing: spend is replaced and the days marked synced only after every page arrived and checked out.
 */
export async function syncMetaAds(now = new Date(), get: MetaGet = graphGet): Promise<MetaRun> {
  const run: MetaRun = { at: now.toISOString(), ok: false };
  const blocked = await metaBlocked();
  if (blocked) return { ...run, error: blocked };
  const cfg = await getMetaConfig();
  const done = async (r: MetaRun) => { await writeJson("metaads.lastRun", { ...r, accountId: cfg.accountId || undefined }); return { ...r, accountId: cfg.accountId || undefined }; };
  if (!cfg.accountId) return done({ ...run, error: "Pick which Meta ad account to read in Settings → Integrations." });
  // One pull at a time: a second Sync now while one runs is refused (and doesn't overwrite the running pull's status).
  const lock = await takeLock(now);
  if (!lock) return { ...run, accountId: cfg.accountId, error: "A Meta pull is already running. Nothing was changed; check back in a minute." };
  // Remember what version was asked for and what Meta said answered, so the card can show it (cleaned text only).
  const seen: Pick<MetaRun, "requestedVersion" | "servedVersion" | "versionWarning"> = {};
  const watched: MetaGet = async (req) => {
    const r = await get(req);
    if (r.requested) seen.requestedVersion = r.requested;
    const served = safeHeaderText(r.served, [token()]);
    if (served) seen.servedVersion = served;
    const warning = safeHeaderText(r.warning, [token()]);
    if (warning && !seen.versionWarning) seen.versionWarning = warning;
    return r;
  };
  const done2 = (r: MetaRun) => done({ ...r, ...seen });
  try {
    const pull = await pullMetaSpend(watched, cfg.accountId, now);
    // Rows and coverage are saved together, and coverage only if the same account is still picked.
    const saved = await db.$transaction(async (tx) => {
      await tx.adSpendDay.deleteMany({ where: { platform: META_PLATFORM, accountId: cfg.accountId, date: { gte: pull.from, lte: pull.to } } });
      await tx.adSpendDay.createMany({ data: pull.rows.map((r) => ({ ...r, platform: META_PLATFORM, accountId: cfg.accountId, syncedAt: now })) });
      const row = await tx.setting.findUnique({ where: { key: "metaads.config" } });
      const latest: MetaConfig = { accountId: "", ...(row ? (typeof row.value === "string" ? JSON.parse(row.value) : row.value) : {}) };
      if (latest.accountId !== cfg.accountId) return false;
      // The window's old coverage is replaced by exactly the Arizona days this pull confirmed. Older coverage is dropped
      // when it was counted another way: the account's zone changed, or it was saved on the account's own days (before
      // the hourly pull). Rows outside the window from such older pulls are never used: only covered months are read,
      // and every covered day was re-saved by the pull that covered it.
      const zoneChanged = !!latest.timeZone && latest.timeZone !== pull.account.timeZone;
      const basisChanged = latest.dayBasis !== pull.dayBasis;
      const next: MetaConfig = { ...latest, accountName: pull.account.name, timeZone: pull.account.timeZone, timeZoneFrom: "meta", currency: pull.account.currency, dayBasis: pull.dayBasis,
        synced: nextCoverage(zoneChanged || basisChanged ? [] : latest.synced, { from: pull.from, to: pull.to }, pull.checks), lastOkAt: now.toISOString() };
      await tx.setting.update({ where: { key: "metaads.config" }, data: { value: JSON.stringify(next) } });
      return true;
    });
    const spendTotal = Math.round(pull.rows.reduce((a, r) => a + r.cost, 0) * 100) / 100;
    const count = (st: string) => pull.checks.filter((c) => c.status === st).length;
    return done2({ ...run, ok: true, from: pull.from, to: pull.to, spendRows: pull.rows.length, spendTotal, pages: pull.pages,
      confirmed: count("confirmed"), noTotal: count("no_total"), mismatch: count("mismatch"), incomplete: count("incomplete"),
      pulledFrom: pull.pulledFrom, pulledTo: pull.pulledTo, accountDaysBad: pull.accountChecks.filter((c) => c.status !== "confirmed").length, dayBasis: pull.dayBasis,
      ...(saved ? {} : { error: "The ad account was changed during the pull, so these days weren't marked as synced for the new account." }) });
  } catch (e) {
    return done2({ ...run, error: scrub(e instanceof MetaError || e instanceof Error ? e.message : String(e)) });
  } finally {
    await dropLock(lock);
  }
}

/** For the Settings card. Never includes the token, only whether it is set. */
export async function metaStatus() {
  const [config, anyRun, blocked] = await Promise.all([getMetaConfig(), getMetaLastRun(), metaBlocked()]);
  // A pull for an earlier ad account isn't shown as this account's status.
  const lastRun = anyRun && anyRun.accountId === config.accountId ? anyRun : null;
  const leadSource = config.leadSourceId ? await db.leadSource.findUnique({ where: { id: config.leadSourceId }, select: { id: true, name: true } }) : null;
  // Synced days are Arizona days (hourly pull), so the window shown is the last 30 Arizona days.
  const window = metaSyncWindow(new Date(), ARIZONA);
  const spend = config.accountId && window
    ? await db.adSpendDay.aggregate({ where: { platform: META_PLATFORM, accountId: config.accountId, date: { gte: window.from } }, _sum: { cost: true, clicks: true } })
    : null;
  const months = window ? [...new Set([window.from.slice(0, 7), window.to.slice(0, 7)])] : [];
  const zone = config.accountId ? metaFiguresStatus(config, months) : { ok: true as const };
  return {
    enabled: metaSyncEnabled(), tokenSet: metaTokenSet(), blocked, config, lastRun, leadSource,
    apiVersion: metaGraphVersion(),
    missingDays: config.accountId && window ? gaps(config.synced, window) : [],
    zoneProblem: zone.ok ? null : zone.reason,
    last30: spend ? { cost: Number(spend._sum.cost ?? 0), clicks: spend._sum.clicks ?? 0 } : null,
  };
}
