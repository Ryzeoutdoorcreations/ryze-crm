/**
 * LSA → GoHighLevel lead sync, wired to RyzeOS: the Google Ads connection from src/lib/google-ads.ts (same sign-in,
 * read-only SELECT queries; no second Google connection), the existing GoHighLevel keys (GHL_TOKEN, GHL_LOCATION_ID),
 * and the LsaGhlSync table for dedupe.
 *
 * OFF BY DEFAULT. A real run (one that writes to GoHighLevel) needs ALL of:
 *   1. Netlify env LSA_GHL_SYNC_ENABLED = "true";
 *   2. the Owner's switch in Settings > Integrations > Google Ads + LSA > "LSA leads → GoHighLevel" (Setting lsaghl.config);
 *   3. Google Ads connected with an account picked, and HighLevel keys set; neither switched off.
 * Nothing runs it on a schedule yet. To schedule it later, add a Netlify scheduled function that calls runLsaGhlSync()
 * (see docs/lsa-ghl-sync.md). A dry run (preview) only needs Google connected; it reads Google and sends nothing.
 *
 * How it avoids a double RyzeOS lead: this sync never creates RyzeOS customers. It only puts the lead in GoHighLevel;
 * GoHighLevel's existing "Contact Created" workflow then posts it to /api/public/highlevel/lead like every other lead
 * (its source "Google LSA" makes the RyzeOS source "Google LSA"). The LSA lead id stays linked through
 * LsaGhlSync.lsaLeadId → LsaLead.googleId (charged / credited) and LsaGhlSync.ghlContactId → Customer.ghlContactId.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { adsReady, adsSearch, getAdsConfig } from "../google-ads";
import { ghlAddNote, ghlAddTags, ghlCreateOpportunity, ghlFindDuplicate, ghlKeysSet, ghlReady, ghlUpsertContact } from "../highlevel";
import { DEFAULT_SOURCE, DEFAULT_TAGS, type LsaLead } from "./core";
import { runSync, type GhlApi, type LeadStore, type Progress, type RunResult } from "./run";

export const ENV_FLAG = "LSA_GHL_SYNC_ENABLED";
const CONFIG_KEY = "lsaghl.config";
const CURSOR_KEY = "lsaghl.cursor"; // last run with no failures (where the next run starts, minus 1 h)
const LAST_KEY = "lsaghl.lastRun"; // summary of the last run, for Settings
const LOCK_KEY = "lsaghl.lock"; // one run at a time (lease)
// A pending lead is only taken over after this long; well past the 10-minute run lock, so a slow run never loses its lead.
const STALE_PENDING_MS = 60 * 60_000;
const DONE = ["synced", "skipped", "exists_in_ghl", "needs_review", "gave_up"];
const DEFAULT_TZ = "America/Phoenix";

/**
 * existingContact: what to do when the lead's contact is already in GoHighLevel. "skip" (default) changes nothing.
 * "note" adds only the details note; not offered in Settings until the live workflows are checked for a "note added" trigger.
 */
export type LsaGhlConfig = { enabled: boolean; pipelineId: string; stageId: string; settleMinutes: number; existingContact: "skip" | "note" };
export type LsaGhlLastRun = { at: string; dryRun: boolean; ok: boolean; found?: number; synced?: number; existing?: number; review?: number; skipped?: number; already?: number; deferred?: number; failed?: number; gaveUp?: number; error?: string | null };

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
  return { enabled: false, pipelineId: "", stageId: "", settleMinutes: 15, existingContact: "skip", ...((await readJson<Partial<LsaGhlConfig>>(CONFIG_KEY)) ?? {}) };
}
export async function saveLsaGhlConfig(c: Partial<LsaGhlConfig>, userId: string) {
  const cur = await getLsaGhlConfig();
  const next: LsaGhlConfig = { ...cur, enabled: c.enabled ?? cur.enabled, pipelineId: (c.pipelineId ?? cur.pipelineId).trim(), stageId: (c.stageId ?? cur.stageId).trim() };
  await writeJson(CONFIG_KEY, next, userId);
  return next;
}

/** What's on and what's missing, for Settings and before any run. */
export async function lsaGhlStatus() {
  const [cfg, ads, ghl, last, counts] = await Promise.all([getLsaGhlConfig(), adsReady(), ghlReady(), readJson<LsaGhlLastRun>(LAST_KEY),
    db.lsaGhlSync.groupBy({ by: ["status"], _count: { _all: true } }).catch(() => [])]);
  const adsCfg = await getAdsConfig();
  const missing: string[] = [];
  if (!envEnabled()) missing.push(`Netlify env ${ENV_FLAG}=true`);
  if (!cfg.enabled) missing.push("the switch below");
  if (!ads) missing.push("Google Ads connected (above)");
  else if (!adsCfg.customerId) missing.push("a Google Ads account picked (above)");
  if (!ghlKeysSet()) missing.push("GHL_TOKEN and GHL_LOCATION_ID in Netlify");
  else if (!ghl) missing.push("HighLevel switched on");
  return {
    cfg, env: envEnabled(), adsReady: ads && !!adsCfg.customerId, ghlReady: ghl, last, missing, live: missing.length === 0,
    counts: Object.fromEntries((counts as { status: string; _count: { _all: number } }[]).map((c) => [c.status, c._count._all])) as Record<string, number>,
  };
}

const progressOf = (r: { ghlContactId: string | null; ghlNew: boolean; tagsAdded: boolean; noteAdded: boolean; opportunity: boolean; attempts: number }): Progress =>
  ({ ghlContactId: r.ghlContactId, ghlNew: r.ghlNew, tagsAdded: r.tagsAdded, noteAdded: r.noteAdded, opportunity: r.opportunity, attempts: r.attempts });

export function dbStore(accountId: string): LeadStore {
  const mine = (l: LsaLead, runId: string) => ({ lsaLeadId: l.id, claimedBy: runId, status: "pending" });
  return {
    async acquireLock(runId, ttlMs) {
      const v = JSON.stringify({ runId });
      try { await db.setting.create({ data: { key: LOCK_KEY, value: v } }); return true; }
      catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; }
      // Taken: only take it over when its holder hasn't touched it for ttlMs (a run that died).
      const r = await db.setting.updateMany({ where: { key: LOCK_KEY, updatedAt: { lt: new Date(Date.now() - ttlMs) } }, data: { value: v } });
      return r.count === 1;
    },
    async releaseLock(runId) {
      const row = await db.setting.findUnique({ where: { key: LOCK_KEY } });
      const holder = (() => { try { return (JSON.parse(String(row?.value ?? "{}")) as { runId?: string }).runId; } catch { return null; } })();
      if (holder === runId) await db.setting.deleteMany({ where: { key: LOCK_KEY, updatedAt: row!.updatedAt } });
    },
    async handled(ids) {
      if (!ids.length) return new Set();
      const rows = await db.lsaGhlSync.findMany({ where: { lsaLeadId: { in: ids }, status: { in: DONE } }, select: { lsaLeadId: true } });
      return new Set(rows.map((r) => r.lsaLeadId));
    },
    async claim(l, runId) {
      try {
        const r = await db.lsaGhlSync.create({ data: { lsaLeadId: l.id, accountId, status: "pending", claimedBy: runId, leadType: l.type, attempts: 1 } });
        return progressOf(r);
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        // Already there: take it back only if the last try failed, or a run died mid-send long ago.
        const r = await db.lsaGhlSync.updateMany({
          where: { lsaLeadId: l.id, OR: [{ status: "failed" }, { status: "pending", updatedAt: { lt: new Date(Date.now() - STALE_PENDING_MS) } }] },
          data: { status: "pending", claimedBy: runId, error: null, attempts: { increment: 1 } },
        });
        if (r.count !== 1) return null;
        const row = await db.lsaGhlSync.findUnique({ where: { lsaLeadId: l.id } });
        return row ? progressOf(row) : null;
      }
    },
    async saveProgress(l, runId, p) {
      const r = await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: p });
      if (r.count !== 1) throw new Error("Another run took this lead over; stopping it here.");
    },
    async finish(l, runId, status, reason) {
      await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: { status, reason: reason ?? null, claimedBy: null, error: null } });
    },
    async markSkipped(l, reason) {
      await db.lsaGhlSync.upsert({ where: { lsaLeadId: l.id }, update: {}, create: { lsaLeadId: l.id, accountId, status: "skipped", reason, leadType: l.type } });
    },
    async markFailed(l, runId, error, gaveUp) {
      await db.lsaGhlSync.updateMany({ where: mine(l, runId), data: { status: gaveUp ? "gave_up" : "failed", error, claimedBy: null } });
    },
    async lastRun() {
      const c = await readJson<{ at: string }>(CURSOR_KEY);
      return c?.at ? new Date(c.at) : null;
    },
    async setLastRun(at) { await writeJson(CURSOR_KEY, { at: at.toISOString() }); },
  };
}

const ghlApi: GhlApi = {
  findContacts: async ({ phone, email }) => ({ byPhone: phone ? await ghlFindDuplicate({ phone }) : null, byEmail: email ? await ghlFindDuplicate({ email }) : null }),
  upsertContact: (b) => ghlUpsertContact(b),
  addTags: (id, tags) => ghlAddTags(id, tags),
  addNote: (id, body) => ghlAddNote(id, body),
  createOpportunity: (b) => ghlCreateOpportunity(b),
};
const never = async (): Promise<never> => { throw new Error("dry run: GoHighLevel must not be called"); };
/** Stand-in for dry runs: any call is a bug, so it throws. */
const noGhl: GhlApi = { findContacts: never, upsertContact: never, addTags: never, addNote: never, createOpportunity: never };
/** Dry runs read the dedupe table but never write it. */
const readOnly = (s: LeadStore): LeadStore => ({ ...s, acquireLock: async () => true, releaseLock: async () => {}, claim: async () => null, saveProgress: async () => {}, finish: async () => {}, markSkipped: async () => {}, markFailed: async () => {}, setLastRun: async () => {} });

/**
 * One run. dryRun = preview: reads Google (needs Google connected), builds what would be sent, sends and saves nothing.
 * A real run refuses unless every switch in lsaGhlStatus() is on.
 */
export async function runLsaGhlSync(opt: { dryRun: boolean; days?: number | null; userId?: string | null }): Promise<RunResult | { error: string }> {
  const st = await lsaGhlStatus();
  if (!st.adsReady) return { error: "Connect Google Ads and pick an account first." };
  if (!opt.dryRun && !st.live) return { error: `LSA → GoHighLevel is off. Still needed: ${st.missing.join(", ")}.` };
  const ads = await getAdsConfig();
  const store = dbStore(ads.customerId);
  try {
    const res = await runSync({
      ads: (q) => adsSearch(ads.customerId, q, ads.loginCustomerId || undefined),
      ghl: opt.dryRun ? noGhl : ghlApi,
      store: opt.dryRun ? readOnly(store) : store,
    }, {
      dryRun: opt.dryRun, days: opt.days, timeZone: ads.timeZone || DEFAULT_TZ, settleMinutes: st.cfg.settleMinutes, existingContact: st.cfg.existingContact,
      config: { locationId: process.env.GHL_LOCATION_ID?.trim() ?? "", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE, pipelineId: st.cfg.pipelineId || null, stageId: st.cfg.stageId || null },
    });
    if (!res.locked) await writeJson(LAST_KEY, { at: new Date().toISOString(), dryRun: opt.dryRun, ok: res.failed === 0 && res.gaveUp === 0, found: res.found, synced: res.synced, existing: res.existing,
      review: res.review, skipped: res.skipped, already: res.already, deferred: res.deferred, failed: res.failed, gaveUp: res.gaveUp,
      error: res.errors[0]?.error ?? res.conversationsError } satisfies LsaGhlLastRun, opt.userId);
    return res;
  } catch (e) {
    const error = (e as Error).message;
    await writeJson(LAST_KEY, { at: new Date().toISOString(), dryRun: opt.dryRun, ok: false, error } satisfies LsaGhlLastRun, opt.userId);
    return { error };
  }
}

// Cost per lead: this table is the certain link LSA lead → GoHighLevel contact → RyzeOS customer, but only where
// status = "synced" AND ghlNew = true (this sync created that contact). A contact that already existed ("exists_in_ghl")
// may be a different inquiry by the same household, so it is not a certain match. Matching leads to deals belongs
// to the reporting code (src/lib/reports.ts / ad-spend.ts), not here.
export const certainLinkWhere = { status: "synced", ghlNew: true } as const;
