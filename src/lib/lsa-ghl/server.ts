/**
 * LSA → GoHighLevel lead sync, wired to RyzeOS: the Google Ads connection from src/lib/google-ads.ts (same sign-in,
 * read-only SELECT queries; no second Google connection), the existing GoHighLevel keys (GHL_TOKEN, GHL_LOCATION_ID),
 * and the LsaGhlSync table for dedupe.
 *
 * REVIEW MODE ONLY: WRITE_MODE below is "off", so a run never writes to GoHighLevel. It reads Google, looks each lead up
 * in GoHighLevel and RyzeOS (reads), and records in_ghl / missing_in_ghl / needs_review for a person to check.
 * Turning writes on needs a code change after ownership and retry safety are proven (see run.ts), not a setting.
 *
 * OFF BY DEFAULT. A real (non-preview) review run needs ALL of:
 *   1. Netlify env LSA_GHL_SYNC_ENABLED = "true";
 *   2. the Owner's switch in Settings > Integrations > Google Ads + LSA > "LSA leads → GoHighLevel" (Setting lsaghl.config);
 *   3. Google Ads connected with an account picked, and HighLevel keys set; neither switched off.
 * Nothing runs it on a schedule yet. To schedule it later, add a Netlify scheduled function that calls runLsaGhlSync()
 * (see docs/lsa-ghl-sync.md). A dry run (preview) only needs Google connected; it reads Google and sends nothing.
 *
 * It never creates RyzeOS customers and never changes the GoHighLevel lead webhook or any other intake path.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { adsReady, adsSearch, getAdsConfig } from "../google-ads";
import { LSA_TOKEN_ENV, ghlLookupContacts, lsaGhlKeysSet, lsaGhlReady, lsaGhlToken } from "../highlevel";
import { phoneKey } from "./core";
import { DEFAULT_SOURCE, DEFAULT_TAGS, type LsaLead } from "./core";
import { lookupOnly, runSync, type CrmLookup, type GhlApi, type LeadStore, type Progress, type RunResult, type Step, type WriteMode } from "./run";

export const ENV_FLAG = "LSA_GHL_SYNC_ENABLED";
const CONFIG_KEY = "lsaghl.config";
// Per Google Ads account (2026-12-18): where its next run starts, what it has provably checked, and its last summary.
// The old global cursor / last-run keys (lsaghl.cursor, lsaghl.lastRun) are never read, so no account inherits another's start time.
const COVERAGE_KEY = (acc: string) => `lsaghl.coverage.${acc}`; // { from, to }: every lead created in [from, to] was checked
const LAST_KEY = (acc: string) => `lsaghl.lastRun.${acc}`; // summary of the last run, for Settings
// One run at a time for ALL accounts (lease). Shared on purpose: it only serializes runs, it holds no per-account state.
const LOCK_KEY = "lsaghl.lock";
// A pending lead is only taken over after this long; well past the 10-minute run lock, so a slow run never loses its lead.
// "resolved" = a person closed it (Settings card); the sync never claims, sweeps or rewrites it.
const DONE = ["synced", "skipped", "in_ghl", "missing_in_ghl", "needs_review", "gave_up", "resolved"];
/** GoHighLevel writes: off. See the header and run.ts; changing this is a reviewed code change, never a setting. */
const WRITE_MODE: WriteMode = "off";
const DEFAULT_TZ = "America/Phoenix";

export type LsaGhlConfig = { enabled: boolean; settleMinutes: number };
export type LsaGhlCoverage = { from: string; to: string };
export type LsaGhlLastRun = { at: string; accountId?: string; dryRun: boolean; ok: boolean; found?: number; synced?: number; inGhl?: number; missing?: number; review?: number; skipped?: number; already?: number; deferred?: number; failed?: number; gaveUp?: number; error?: string | null };

async function readJson<T>(key: string): Promise<T | null> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return null;
  try { return (typeof row.value === "string" ? JSON.parse(row.value) : row.value) as T; } catch { return null; }
}
async function writeJson(key: string, value: unknown, userId?: string | null) {
  const v = JSON.stringify(value);
  await db.setting.upsert({ where: { key }, update: { value: v, updatedById: userId ?? null }, create: { key, value: v, updatedById: userId ?? null } });
}

export const envEnabled = () => process.env[ENV_FLAG]?.trim().toLowerCase() === "true";
export async function getLsaGhlConfig(): Promise<LsaGhlConfig> {
  const saved = (await readJson<Partial<LsaGhlConfig>>(CONFIG_KEY)) ?? {};
  return { enabled: saved.enabled === true, settleMinutes: typeof saved.settleMinutes === "number" && saved.settleMinutes >= 15 ? saved.settleMinutes : 15 };
}
export async function saveLsaGhlConfig(c: Partial<LsaGhlConfig>, userId: string) {
  const cur = await getLsaGhlConfig();
  const next: LsaGhlConfig = { ...cur, enabled: c.enabled ?? cur.enabled };
  await writeJson(CONFIG_KEY, next, userId);
  return next;
}

/** What's on and what's missing, for Settings and before any run. */
export async function lsaGhlStatus() {
  const adsCfg = await getAdsConfig();
  const acc = adsCfg.customerId || "";
  // Counts are for the connected Google Ads account only; rows of other accounts are counted apart and never shown.
  const [cfg, ads, ghl, last, coverage, counts, otherAccounts] = await Promise.all([getLsaGhlConfig(), adsReady(), lsaGhlReady(),
    acc ? readJson<LsaGhlLastRun>(LAST_KEY(acc)) : Promise.resolve(null), acc ? readJson<LsaGhlCoverage>(COVERAGE_KEY(acc)) : Promise.resolve(null),
    acc ? db.lsaGhlSync.groupBy({ by: ["status"], where: { accountId: acc }, _count: { _all: true } }).catch(() => []) : Promise.resolve([]),
    db.lsaGhlSync.count({ where: { accountId: { not: acc } } }).catch(() => 0)]);
  const missing: string[] = [];
  if (!envEnabled()) missing.push(`Netlify env ${ENV_FLAG}=true`);
  if (!cfg.enabled) missing.push("the switch below");
  if (!ads) missing.push("Google Ads connected (above)");
  else if (!adsCfg.customerId) missing.push("a Google Ads account picked (above)");
  if (!lsaGhlKeysSet()) missing.push(`${LSA_TOKEN_ENV} (or GHL_TOKEN) and GHL_LOCATION_ID in Netlify`);
  else if (!ghl) missing.push("HighLevel switched on");
  return {
    cfg, env: envEnabled(), writeMode: WRITE_MODE, adsReady: ads && !!adsCfg.customerId, ghlReady: ghl, last, missing, live: missing.length === 0,
    counts: Object.fromEntries((counts as { status: string; _count: { _all: number } }[]).map((c) => [c.status, c._count._all])) as Record<string, number>,
    otherAccounts, accountId: acc, coverage, ghlToken: lsaGhlToken().which,
  };
}

type SyncRow = { ghlContactId: string | null; owned: boolean; tagsAdded: boolean; noteAdded: boolean; inflight: string | null; attempts: number };
const progressOf = (r: SyncRow): Progress =>
  ({ ghlContactId: r.ghlContactId, owned: r.owned, tagsAdded: r.tagsAdded, noteAdded: r.noteAdded, inflight: (r.inflight as Step | null) ?? null, attempts: r.attempts });

/**
 * The dedupe store. It writes only sync columns; the person's columns (reviewNote, reviewedById, reviewedAt) are written
 * only by the Settings actions below, so a run can never overwrite a person's note. Every change to a row a run holds is
 * conditional on (claimedBy = this run AND status = pending): once a person changes the status, or a newer run has taken
 * the lead over, a late call changes nothing and reports false.
 */
export function dbStore(accountId: string): LeadStore {
  // Every row is (accountId, lsaLeadId): nothing here assumes Google lead ids are unique across accounts.
  const key = (id: string) => ({ accountId_lsaLeadId: { accountId, lsaLeadId: id } });
  const mine = (l: LsaLead, runId: string) => ({ accountId, lsaLeadId: l.id, claimedBy: runId, status: "pending" });
  const noProgress = { ghlContactId: null, owned: false, tagsAdded: false, noteAdded: false, inflight: null };
  return {
    async acquireLock(runId, ttlMs) {
      const v = JSON.stringify({ runId });
      try { await db.setting.create({ data: { key: LOCK_KEY, value: v } }); return true; }
      catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; }
      // Taken: only take it over when its holder hasn't touched it for ttlMs (a run that died).
      const r = await db.setting.updateMany({ where: { key: LOCK_KEY, updatedAt: { lt: new Date(Date.now() - ttlMs) } }, data: { value: v } });
      return r.count === 1;
    },
    async renewLock(runId) {
      // Same value, new updatedAt; only while this run still holds it.
      const v = JSON.stringify({ runId });
      const r = await db.setting.updateMany({ where: { key: LOCK_KEY, value: { equals: v } }, data: { value: v } });
      return r.count === 1;
    },
    async releaseLock(runId) {
      const row = await db.setting.findUnique({ where: { key: LOCK_KEY } });
      const holder = (() => { try { return (JSON.parse(String(row?.value ?? "{}")) as { runId?: string }).runId; } catch { return null; } })();
      if (holder === runId) await db.setting.deleteMany({ where: { key: LOCK_KEY, updatedAt: row!.updatedAt } });
    },
    async handled(ids) {
      if (!ids.length) return new Set();
      const rows = await db.lsaGhlSync.findMany({ where: { accountId, lsaLeadId: { in: ids }, status: { in: DONE } }, select: { lsaLeadId: true } });
      return new Set(rows.map((r) => r.lsaLeadId));
    },
    async claim(l, runId) {
      try {
        const r = await db.lsaGhlSync.create({ data: { lsaLeadId: l.id, accountId, status: "pending", claimedBy: runId, leadType: l.type, attempts: 1 } });
        return progressOf(r);
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        // Already there: only a failed one can be taken back (stale pending rows are settled by sweep first).
        const r = await db.lsaGhlSync.updateMany({ where: { accountId, lsaLeadId: l.id, status: "failed" }, data: { status: "pending", claimedBy: runId, error: null, attempts: { increment: 1 } } });
        if (r.count !== 1) return null;
        const row = await db.lsaGhlSync.findUnique({ where: key(l.id) });
        return row ? progressOf(row) : null;
      }
    },
    async saveProgress(l, runId, p) {
      const r = await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: p });
      return r.count === 1;
    },
    async finish(l, runId, status, reason, contactId) {
      const r = await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: { status, reason, claimedBy: null, error: null, ...(contactId ? { ghlContactId: contactId } : {}) } });
      return r.count === 1;
    },
    async markSkipped(l, reason) {
      try { await db.lsaGhlSync.create({ data: { lsaLeadId: l.id, accountId, status: "skipped", reason, leadType: l.type } }); return; }
      catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; }
      // A failed lead Google now says to skip (e.g. wiped out): stop retrying it. With GoHighLevel progress on record → a person.
      await db.lsaGhlSync.updateMany({ where: { accountId, lsaLeadId: l.id, status: "failed", ...noProgress }, data: { status: "skipped", reason, claimedBy: null } });
      await db.lsaGhlSync.updateMany({ where: { accountId, lsaLeadId: l.id, status: "failed" }, data: { status: "needs_review", reason: `${reason}, but an earlier attempt recorded GoHighLevel progress`, claimedBy: null } });
    },
    async markFailed(l, runId, error, gaveUp) {
      const r = await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: { status: gaveUp ? "gave_up" : "failed", error, claimedBy: null } });
      return r.count === 1;
    },
    async sweep(staleMs) {
      const cutoff = new Date(Date.now() - staleMs);
      const stale = { accountId, status: "pending", updatedAt: { lt: cutoff } };
      // A run died holding these. A write in flight may or may not have reached GoHighLevel: review, never retry.
      const toReview = await db.lsaGhlSync.updateMany({ where: { ...stale, inflight: { not: null } },
        data: { status: "needs_review", reason: "a run stopped during a GoHighLevel write; it may or may not have been saved", claimedBy: null } });
      // Nothing in flight: look again (a lead with other progress on record goes to review when claimed).
      await db.lsaGhlSync.updateMany({ where: { ...stale, inflight: null }, data: { status: "failed", error: "a run stopped before finishing", claimedBy: null } });
      // Least recently tried first: a claim bumps updatedAt, so every failed lead gets its turn.
      const failed = await db.lsaGhlSync.findMany({ where: { status: "failed", accountId }, orderBy: [{ updatedAt: "asc" }, { lsaLeadId: "asc" }], select: { lsaLeadId: true }, take: 200 });
      return { toReview: toReview.count, retryIds: failed.map((f) => f.lsaLeadId) };
    },
    async markUnreadable(ids, reason) {
      if (!ids.length) return 0;
      const r = await db.lsaGhlSync.updateMany({ where: { accountId, lsaLeadId: { in: ids }, status: "failed" }, data: { status: "needs_review", reason, claimedBy: null } });
      return r.count;
    },
    async lastRun() {
      const c = await readJson<Partial<LsaGhlCoverage>>(COVERAGE_KEY(accountId));
      const d = c?.to ? new Date(c.to) : null;
      return d && !Number.isNaN(d.getTime()) ? d : null;
    },
    async setLastRun(at, since) {
      // Coverage only grows when the new window touches the old one; a gap starts it over from this run's start.
      const prev = await readJson<Partial<LsaGhlCoverage>>(COVERAGE_KEY(accountId));
      const pf = prev?.from ? new Date(prev.from) : null, pt = prev?.to ? new Date(prev.to) : null;
      const joined = pf && pt && !Number.isNaN(pf.getTime()) && !Number.isNaN(pt.getTime()) && since.getTime() <= pt.getTime();
      await writeJson(COVERAGE_KEY(accountId), { from: (joined && pf!.getTime() < since.getTime() ? pf! : since).toISOString(), to: at.toISOString() } satisfies LsaGhlCoverage);
    },
  };
}

/**
 * GoHighLevel for real runs: lookups only. The create / tags / note helpers in highlevel.ts are not imported here, so
 * this build has no path from a run to a GoHighLevel write, whatever WRITE_MODE or the database say.
 */
const ghlApi: GhlApi = lookupOnly({
  findContacts: async ({ phone, email }) => {
    const ph = phone ? await ghlLookupContacts({ phone }) : { ids: [], truncated: false };
    const em = email ? await ghlLookupContacts({ email }) : { ids: [], truncated: false };
    return { byPhone: ph.ids, byEmail: em.ids, truncated: ph.truncated || em.truncated };
  },
  createContact: async () => { throw new Error("not available in this build"); },
  addTags: async () => { throw new Error("not available in this build"); },
  addNote: async () => { throw new Error("not available in this build"); },
});
const never = async (): Promise<never> => { throw new Error("dry run: GoHighLevel must not be called"); };
/** Stand-in for dry runs: any call is a bug, so it throws. */
const noGhl: GhlApi = { findContacts: never, createContact: never, addTags: never, addNote: never };

/** RyzeOS customers with this phone (last 10 digits, phone or phone2) or email. Read only. */
const crmLookup: CrmLookup = async ({ phone, email }) => {
  const key = phoneKey(phone);
  const ors = [
    ...(key ? [{ phone: { contains: key.slice(-4) } }, { phone2: { contains: key.slice(-4) } }] : []),
    ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
  ];
  if (!ors.length) return 0;
  const rows = await db.customer.findMany({ where: { OR: ors }, select: { phone: true, phone2: true, email: true }, take: 100 });
  return rows.filter((c) => (key && (phoneKey(c.phone) === key || phoneKey(c.phone2) === key)) || (email && c.email?.toLowerCase() === email.toLowerCase())).length;
};
/** Dry runs read the dedupe table but never write it. */
const readOnly = (s: LeadStore): LeadStore => ({ ...s, acquireLock: async () => true, renewLock: async () => true, releaseLock: async () => {}, claim: async () => null, saveProgress: async () => false, finish: async () => false,
  markSkipped: async () => {}, markFailed: async () => false, sweep: async () => ({ toReview: 0, retryIds: [] }), markUnreadable: async () => 0, setLastRun: async () => {} });

/**
 * One run. dryRun = preview: reads Google (needs Google connected), builds what would be sent, sends and saves nothing.
 * A real run refuses unless every switch in lsaGhlStatus() is on.
 */
export async function runLsaGhlSync(opt: { dryRun: boolean; days?: number | null; userId?: string | null; budgetMs?: number; maxLeads?: number }): Promise<RunResult | { error: string }> {
  const st = await lsaGhlStatus();
  if (!st.adsReady) return { error: "Connect Google Ads and pick an account first." };
  if (!opt.dryRun && !st.live) return { error: `LSA → GoHighLevel is off. Still needed: ${st.missing.join(", ")}.` };
  const ads = await getAdsConfig();
  const store = dbStore(ads.customerId);
  try {
    const res = await runSync({
      ads: (q) => adsSearch(ads.customerId, q, ads.loginCustomerId || undefined),
      ghl: opt.dryRun ? noGhl : ghlApi,
      crm: crmLookup,
      store: opt.dryRun ? readOnly(store) : store,
    }, {
      dryRun: opt.dryRun, days: opt.days, timeZone: ads.timeZone || DEFAULT_TZ, settleMinutes: st.cfg.settleMinutes, writeMode: WRITE_MODE,
      budgetMs: opt.budgetMs, maxLeads: opt.maxLeads,
      config: { locationId: process.env.GHL_LOCATION_ID?.trim() ?? "", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE },
    });
    if (!res.locked) await writeJson(LAST_KEY(ads.customerId), { at: new Date().toISOString(), accountId: ads.customerId, dryRun: opt.dryRun, ok: res.failed === 0 && res.gaveUp === 0, found: res.found, synced: res.synced, inGhl: res.inGhl, missing: res.missing,
      review: res.review, skipped: res.skipped, already: res.already, deferred: res.deferred, failed: res.failed, gaveUp: res.gaveUp,
      error: res.errors[0]?.error ?? res.conversationsError } satisfies LsaGhlLastRun, opt.userId);
    return res;
  } catch (e) {
    const error = (e as Error).message;
    await writeJson(LAST_KEY(ads.customerId), { at: new Date().toISOString(), accountId: ads.customerId, dryRun: opt.dryRun, ok: false, error } satisfies LsaGhlLastRun, opt.userId);
    return { error };
  }
}

// Cost per lead: in review mode no row is a certain LSA lead → customer link. "in_ghl" only means some GoHighLevel contact
// has that phone/email (could be someone else in the household). Matching leads to deals belongs to the reporting code.

/** The Google Ads account the review screen and actions are limited to: the connected one ("" when none is picked). */
export async function reviewAccountId() { return (await getAdsConfig()).customerId || ""; }

/**
 * Rows a person should look at, for the connected Google account only (no contact details stored here; open the LSA
 * lead in Google by its id). `version` is the row's updatedAt as the page saw it: every action sends it back and is
 * refused if the row changed since (a run, another person or another tab). `history` = the latest notes/decisions.
 */
export async function lsaGhlReviewList(take = 20, accountId?: string) {
  const acc = accountId ?? await reviewAccountId();
  if (!acc) return [];
  const rows = await db.lsaGhlSync.findMany({ where: { accountId: acc, status: { in: REVIEWABLE } }, orderBy: { updatedAt: "desc" }, take,
    select: { lsaLeadId: true, status: true, reason: true, leadType: true, error: true, updatedAt: true, reviewNote: true, reviewedAt: true } });
  const events = rows.length ? await db.lsaGhlReviewEvent.findMany({ where: { accountId: acc, lsaLeadId: { in: rows.map((r) => r.lsaLeadId) } }, orderBy: { createdAt: "desc" }, take: 200 }) : [];
  const names = new Map((events.length ? await db.user.findMany({ where: { id: { in: [...new Set(events.map((e) => e.userId))] } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, account: acc, version: r.updatedAt.toISOString(),
    history: events.filter((e) => e.lsaLeadId === r.lsaLeadId).slice(0, 5).map((e) => ({ ...e, who: names.get(e.userId) ?? "someone" })) }));
}

// ── A person's decisions (Owner, Settings card). Only these write reviewNote / reviewedById / reviewedAt and the
// LsaGhlReviewEvent history. Each one is limited to the connected Google account and to the exact row version the
// person saw, and writes the row change and its history entry in one transaction (both or neither).
const REVIEWABLE = ["needs_review", "missing_in_ghl", "gave_up"];
export type ReviewOp = "resolve" | "note" | "recheck";
export type ReviewResult = { ok: true } | { ok: false; error: string };
const STALE = "This lead changed since you opened the page (a check ran or someone else acted). Nothing was saved; look at it again.";
const cleanNote = (n: string) => n.replace(/\s+/g, " ").trim().slice(0, 500);

const DB_ERROR = "Couldn't save because of a database problem. Nothing was saved; try again in a minute.";

/** The connected account, read inside the transaction and share-locked, so an account switch waits for this action. */
async function connectedAccountLocked(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<{ value: unknown }[]>`SELECT value FROM "Setting" WHERE key = 'googleads.config' FOR SHARE`;
  const v = rows[0]?.value;
  const o = (typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v) as { customerId?: unknown } | null;
  return typeof o?.customerId === "string" ? o.customerId : "";
}

/**
 * One review action. Refused (nothing saved) unless, checked inside one transaction:
 *  - `pageAccount` (the account the page was loaded under) is still the connected Google Ads account; the config row is
 *    share-locked, so a switch can't land between this check and the save (it waits for the commit);
 *  - the lead exists for that account (rows are keyed by account + lead id);
 *  - the row's updatedAt equals `seenVersion` (any change since the page loaded → look again);
 *  - the status allows it (Done: needs_review / missing_in_ghl / gave_up; Check again: needs_review / missing_in_ghl;
 *    note: any of those). A pending lead (a run holds it) is never changed.
 * The row change and its history entry commit together or not at all. A database error → a plain "nothing saved"
 * answer, never a crash. Nothing is sent to Google or GoHighLevel.
 */
export async function lsaGhlReview(p: { op: ReviewOp; lsaLeadId: string; pageAccount: string; seenVersion: string; note: string; userId: string }): Promise<ReviewResult> {
  if (!p.pageAccount) return { ok: false, error: "Connect Google Ads and pick an account first." };
  const seen = new Date(p.seenVersion);
  if (!p.seenVersion || Number.isNaN(seen.getTime())) return { ok: false, error: STALE };
  const note = cleanNote(p.note);
  const allowed = p.op === "recheck" ? ["needs_review", "missing_in_ghl"] : REVIEWABLE;
  try {
    return await db.$transaction(async (tx) => {
      const acc = await connectedAccountLocked(tx);
      if (!acc) return { ok: false as const, error: "Connect Google Ads and pick an account first." };
      if (acc !== p.pageAccount) return { ok: false as const, error: "The Google Ads account was changed since you opened this page. Nothing was saved; look again." };
      const cur = await tx.lsaGhlSync.findUnique({ where: { accountId_lsaLeadId: { accountId: acc, lsaLeadId: p.lsaLeadId } }, select: { status: true } });
      if (!cur) return { ok: false as const, error: "No such lead for the connected Google Ads account." };
      // Always a newer version than the one seen, even within the same millisecond, so a second action on the same view fails.
      const now = new Date(Math.max(Date.now(), seen.getTime() + 1));
      const data = p.op === "resolve" ? { status: "resolved", reviewNote: note || null, reviewedById: p.userId, reviewedAt: now }
        : p.op === "recheck" ? { status: "failed", error: "a person asked to check again", reviewedById: p.userId, reviewedAt: now }
        : { reviewNote: note || null, reviewedById: p.userId, reviewedAt: now };
      const r = await tx.lsaGhlSync.updateMany({ where: { accountId: acc, lsaLeadId: p.lsaLeadId, updatedAt: seen, status: { in: allowed } }, data: { ...data, updatedAt: now } });
      if (r.count !== 1) return { ok: false as const, error: STALE };
      await tx.lsaGhlReviewEvent.create({ data: { lsaLeadId: p.lsaLeadId, accountId: acc, action: p.op, note: note || null, userId: p.userId,
        statusBefore: cur.status, statusAfter: p.op === "resolve" ? "resolved" : p.op === "recheck" ? "failed" : cur.status } });
      return { ok: true as const };
    });
  } catch (e) {
    console.error("lsaGhlReview failed (rolled back)", e);
    return { ok: false, error: DB_ERROR };
  }
}
