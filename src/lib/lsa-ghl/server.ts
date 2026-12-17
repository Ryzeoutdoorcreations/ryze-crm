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
 * (its tags "lsa lead"/"google lsa" make the source "Google LSA"). The LSA lead id stays linked through
 * LsaGhlSync.lsaLeadId → LsaLead.googleId (charged / credited) and LsaGhlSync.ghlContactId → Customer.ghlContactId.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { adsReady, adsSearch, getAdsConfig } from "../google-ads";
import { ghlAddNote, ghlCreateOpportunity, ghlKeysSet, ghlReady, ghlUpsertContact } from "../highlevel";
import { DEFAULT_SOURCE, DEFAULT_TAGS, type LsaLead } from "./core";
import { runSync, type GhlApi, type LeadStore, type RunResult } from "./run";

export const ENV_FLAG = "LSA_GHL_SYNC_ENABLED";
const CONFIG_KEY = "lsaghl.config";
const CURSOR_KEY = "lsaghl.cursor"; // last run with no failures (where the next run starts, minus 1 h)
const LAST_KEY = "lsaghl.lastRun"; // summary of the last run, for Settings
const STALE_PENDING_MS = 30 * 60_000;
const DEFAULT_TZ = "America/Phoenix";

export type LsaGhlConfig = { enabled: boolean; pipelineId: string; stageId: string };
export type LsaGhlLastRun = { at: string; dryRun: boolean; ok: boolean; found?: number; synced?: number; skipped?: number; already?: number; failed?: number; error?: string | null };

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
  return { enabled: false, pipelineId: "", stageId: "", ...((await readJson<Partial<LsaGhlConfig>>(CONFIG_KEY)) ?? {}) };
}
export async function saveLsaGhlConfig(c: Partial<LsaGhlConfig>, userId: string) {
  const cur = await getLsaGhlConfig();
  const next: LsaGhlConfig = { enabled: c.enabled ?? cur.enabled, pipelineId: (c.pipelineId ?? cur.pipelineId).trim(), stageId: (c.stageId ?? cur.stageId).trim() };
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

function dbStore(accountId: string): LeadStore {
  return {
    async handled(ids) {
      if (!ids.length) return new Set();
      const rows = await db.lsaGhlSync.findMany({ where: { lsaLeadId: { in: ids }, status: { in: ["synced", "skipped"] } }, select: { lsaLeadId: true } });
      return new Set(rows.map((r) => r.lsaLeadId));
    },
    async claim(l: LsaLead) {
      try {
        await db.lsaGhlSync.create({ data: { lsaLeadId: l.id, accountId, status: "pending", leadType: l.type, attempts: 1 } });
        return true;
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        // Already there: take it back only if the last try failed, or a run died mid-send long ago.
        const r = await db.lsaGhlSync.updateMany({
          where: { lsaLeadId: l.id, OR: [{ status: "failed" }, { status: "pending", updatedAt: { lt: new Date(Date.now() - STALE_PENDING_MS) } }] },
          data: { status: "pending", error: null, attempts: { increment: 1 } },
        });
        return r.count === 1;
      }
    },
    async markSynced(l, r) {
      await db.lsaGhlSync.update({ where: { lsaLeadId: l.id }, data: { status: "synced", ghlContactId: r.ghlContactId, ghlNew: r.ghlNew, opportunity: r.opportunity, error: null } });
    },
    async markSkipped(l, reason) {
      await db.lsaGhlSync.upsert({ where: { lsaLeadId: l.id }, update: { status: "skipped", reason }, create: { lsaLeadId: l.id, accountId, status: "skipped", reason, leadType: l.type } });
    },
    async markFailed(l, error) {
      await db.lsaGhlSync.update({ where: { lsaLeadId: l.id }, data: { status: "failed", error } });
    },
    async lastRun() {
      const c = await readJson<{ at: string }>(CURSOR_KEY);
      return c?.at ? new Date(c.at) : null;
    },
    async setLastRun(at) { await writeJson(CURSOR_KEY, { at: at.toISOString() }); },
  };
}

const ghlApi: GhlApi = {
  upsertContact: (b) => ghlUpsertContact(b),
  addNote: (id, body) => ghlAddNote(id, body),
  createOpportunity: (b) => ghlCreateOpportunity(b),
};
/** Stand-in for dry runs: any call is a bug, so it throws. */
const noGhl: GhlApi = {
  upsertContact: async () => { throw new Error("dry run: GoHighLevel must not be called"); },
  addNote: async () => { throw new Error("dry run: GoHighLevel must not be called"); },
  createOpportunity: async () => { throw new Error("dry run: GoHighLevel must not be called"); },
};
/** Dry runs read the dedupe table but never write it. */
const readOnly = (s: LeadStore): LeadStore => ({ ...s, claim: async () => false, markSynced: async () => {}, markSkipped: async () => {}, markFailed: async () => {}, setLastRun: async () => {} });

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
      dryRun: opt.dryRun, days: opt.days, timeZone: ads.timeZone || DEFAULT_TZ,
      config: { locationId: process.env.GHL_LOCATION_ID?.trim() ?? "", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE, pipelineId: st.cfg.pipelineId || null, stageId: st.cfg.stageId || null },
    });
    await writeJson(LAST_KEY, { at: new Date().toISOString(), dryRun: opt.dryRun, ok: res.failed === 0, found: res.found, synced: res.synced, skipped: res.skipped, already: res.already, failed: res.failed,
      error: res.errors[0]?.error ?? res.conversationsError } satisfies LsaGhlLastRun, opt.userId);
    return res;
  } catch (e) {
    const error = (e as Error).message;
    await writeJson(LAST_KEY, { at: new Date().toISOString(), dryRun: opt.dryRun, ok: false, error } satisfies LsaGhlLastRun, opt.userId);
    return { error };
  }
}

/** For cost per lead: the LSA lead(s) behind a RyzeOS customer, via the GoHighLevel contact this sync made/updated. */
export async function lsaLeadsForCustomer(customerId: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { ghlContactId: true } });
  const viaGhl = c?.ghlContactId ? await db.lsaGhlSync.findMany({ where: { ghlContactId: c.ghlContactId, status: "synced" }, select: { lsaLeadId: true } }) : [];
  const ids = viaGhl.map((r) => r.lsaLeadId);
  return db.lsaLead.findMany({ where: { OR: [{ customerId }, ...(ids.length ? [{ googleId: { in: ids } }] : [])] }, orderBy: { receivedAt: "asc" } });
}
