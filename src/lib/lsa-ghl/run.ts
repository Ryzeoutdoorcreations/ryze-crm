/**
 * One LSA → GoHighLevel sync run, with everything outside passed in (Google Ads search, GoHighLevel, RyzeOS customer
 * lookup, the dedupe store, the clock). server.ts wires the real ones; the tests pass fakes and fixture rows.
 *
 * REVIEW MODE (writeMode "off", the only mode server.ts uses): reads Google and looks each settled lead up in GoHighLevel
 * and RyzeOS (reads only), then records what it found: in_ghl (already there, untouched), missing_in_ghl (not there: a
 * person should check), needs_review (ambiguous or uncertain). Nothing is written to GoHighLevel.
 *
 * Why writes are off (David's reviews, 2026-12-17): GoHighLevel has no Idempotency-Key for creating contacts; the
 * duplicate lookup isn't atomic with a create; upsert replaces tags and overwrites fields; whether re-adding a tag
 * re-fires workflows is unknown. So nothing here can prove a contact is ours or that a retried write is safe.
 *
 * The write path ("create_new") is kept for review and tests only, built so it can never blindly repeat a write:
 *  - each write (create, tags, note) is first recorded as in flight; on success the mark is cleared and the step saved;
 *  - an error that may have been saved (timeout, network, 5xx…) → needs_review, never retried;
 *    only answers that say nothing was saved (HighLevel 400/401/403/404/409/422/429) can be retried;
 *  - a lead claimed again with a write still marked in flight (run died) → needs_review, never retried;
 *  - Create only (never upsert), and only when lookup found nobody in GoHighLevel and no RyzeOS customer matches;
 *    tags and note only on a contact this sync's own create returned.
 *
 * Every mode:
 *  - one run at a time (lease lock); each lead claimed before anything, so two runs never handle the same lead;
 *  - stranded leads: rows left pending by a run that died are swept (write in flight → needs_review; none → retry) and
 *    failed leads are re-read from Google by id, so they can't fall out of the time window and be lost;
 *  - phone and email matching two different GoHighLevel contacts → needs_review;
 *  - settle time before a lead is looked at; first run doesn't backfill; ≤ maxLeads and ≤ budget per run;
 *  - the start time only moves when nothing failed and nothing was left over.
 * dryRun: reads Google only, writes nothing anywhere, calls nothing in GoHighLevel.
 */
import { buildContact, buildNote, conversationsQuery, leadsByIdQuery, leadsQuery, normalizePhone, parseAccountTime, parseConversationRows, parseLeadRow, sinceFor, skipReason, tagsFor,
  type LsaConversation, type LsaLead, type SyncConfig } from "./core";

export const MAX_ATTEMPTS = 5;
export const DEFAULT_SETTLE_MINUTES = 15;
export const DEFAULT_MAX_LEADS = 50;
export const STALE_PENDING_MS = 60 * 60_000;
export const RETRY_WAITS_MS = [2_000, 5_000, 15_000];

export type WriteMode = "off" | "create_new";
export type Step = "create" | "tags" | "note";
export type GhlApi = {
  /** Existing contact ids for this phone / email (read only). */
  findContacts(p: { phone: string | null; email: string | null }): Promise<{ byPhone: string | null; byEmail: string | null }>;
  createContact(body: ReturnType<typeof buildContact>): Promise<{ contactId: string }>;
  addTags(contactId: string, tags: string[]): Promise<void>;
  addNote(contactId: string, body: string): Promise<void>;
};
/** RyzeOS customers with this phone / email (read only). */
export type CrmLookup = (p: { phone: string | null; email: string | null }) => Promise<number>;
export type AdsSearch = (query: string) => Promise<unknown[]>;

/** What earlier tries already did. `inflight` = a write was started and never confirmed either way. */
export type Progress = { ghlContactId: string | null; owned: boolean; tagsAdded: boolean; noteAdded: boolean; inflight: Step | null; attempts: number };
export type FinalStatus = "synced" | "in_ghl" | "missing_in_ghl" | "needs_review";
export type LeadStore = {
  acquireLock(runId: string, ttlMs: number): Promise<boolean>;
  releaseLock(runId: string): Promise<void>;
  /** Of these ids, the finished ones (anything but failed / pending). */
  handled(ids: string[]): Promise<Set<string>>;
  /** Claims the lead for this run. Null when another run holds it or it's finished; else what earlier tries did. */
  claim(lead: LsaLead, runId: string): Promise<Progress | null>;
  /** Throws when this run no longer holds the lead. */
  saveProgress(lead: LsaLead, runId: string, p: Partial<Progress>): Promise<void>;
  finish(lead: LsaLead, runId: string, status: FinalStatus, reason: string, contactId?: string | null): Promise<void>;
  markSkipped(lead: LsaLead, reason: string): Promise<void>;
  markFailed(lead: LsaLead, runId: string, error: string, gaveUp: boolean): Promise<void>;
  /** Pending rows untouched for staleMs: write in flight → needs_review, else → failed. Returns how many went to review
   *  and the ids of every failed row (to re-read from Google by id). */
  sweep(staleMs: number): Promise<{ toReview: number; retryIds: string[] }>;
  lastRun(): Promise<Date | null>;
  setLastRun(at: Date): Promise<void>;
};

export type RunOptions = {
  now?: Date; days?: number | null; dryRun?: boolean; timeZone: string; config: SyncConfig; withConversations?: boolean;
  settleMinutes?: number; maxLeads?: number; writeMode?: WriteMode; runId?: string;
  sleep?: (ms: number) => Promise<void>; budgetMs?: number; clock?: () => number;
};
export type Preview = { leadId: string; contact: ReturnType<typeof buildContact>; tags: string[]; note: string };
export type RunResult = {
  since: Date; found: number; synced: number; inGhl: number; missing: number; review: number; skipped: number; already: number; deferred: number;
  failed: number; gaveUp: number; swept: number; reread: number;
  errors: { leadId: string; error: string }[]; conversationsError: string | null; previews: Preview[]; dryRun: boolean; locked: boolean; writeMode: WriteMode;
};

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);
const isRateLimit = (e: unknown) => /^HighLevel 429\b/.test(msg(e)) || /too many requests/i.test(msg(e));

/** Whether a failed GoHighLevel write may still have been saved. Only an explicit "rejected" answer counts as not saved. */
export function writeOutcome(e: unknown): "not_saved" | "uncertain" {
  return /^HighLevel (400|401|403|404|409|422|429)\b/.test(msg(e)) ? "not_saved" : "uncertain";
}

/** Calls `f`, waiting and retrying only on a rate limit (GoHighLevel saved nothing). */
export async function withRateLimitRetry<T>(f: () => Promise<T>, sleep: (ms: number) => Promise<void>, waits = RETRY_WAITS_MS): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); }
    catch (e) { if (!isRateLimit(e) || i >= waits.length) throw e; await sleep(waits[i]); }
  }
}

class Uncertain extends Error { constructor(public step: Step, cause: string) { super(`${step} may or may not have been saved in GoHighLevel (${cause})`); } }
class Review extends Error {}

export async function runSync(deps: { ads: AdsSearch; ghl: GhlApi; crm: CrmLookup; store: LeadStore }, opt: RunOptions): Promise<RunResult> {
  const now = opt.now ?? new Date();
  const dryRun = !!opt.dryRun;
  const writeMode: WriteMode = opt.writeMode ?? "off";
  const runId = opt.runId ?? `run_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`;
  const settleMs = (opt.settleMinutes ?? DEFAULT_SETTLE_MINUTES) * 60_000;
  const maxLeads = opt.maxLeads ?? DEFAULT_MAX_LEADS;
  const sleep = opt.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const read = <T,>(f: () => Promise<T>) => withRateLimitRetry(f, sleep);
  const clock = opt.clock ?? Date.now;
  const stopAt = clock() + (opt.budgetMs ?? 8 * 60_000);
  const since = sinceFor(now, await deps.store.lastRun(), opt.days);
  const res: RunResult = { since, found: 0, synced: 0, inGhl: 0, missing: 0, review: 0, skipped: 0, already: 0, deferred: 0, failed: 0, gaveUp: 0, swept: 0, reread: 0,
    errors: [], conversationsError: null, previews: [], dryRun, locked: false, writeMode };

  if (!dryRun && !(await deps.store.acquireLock(runId, 10 * 60_000))) { res.locked = true; return res; }
  try {
    const leads = (await deps.ads(leadsQuery(since, opt.timeZone))).map(parseLeadRow).filter((l): l is LsaLead => !!l);
    if (!dryRun) {
      // Stranded and failed leads: settle what a dead run left, and re-read failed ones by id wherever they are in time.
      const sw = await deps.store.sweep(STALE_PENDING_MS);
      res.swept = sw.toReview; res.review += sw.toReview;
      const have = new Set(leads.map((l) => l.id));
      const q = leadsByIdQuery(sw.retryIds.filter((id) => !have.has(id)));
      if (q) { const extra = (await deps.ads(q)).map(parseLeadRow).filter((l): l is LsaLead => !!l); res.reread = extra.length; leads.push(...extra); }
    }
    res.found = leads.length;
    const handled = await deps.store.handled(leads.map((l) => l.id));
    const settledBefore = now.getTime() - settleMs;
    const todo: LsaLead[] = [];
    let capped = false;
    for (const l of leads) {
      if (handled.has(l.id)) { res.already++; continue; }
      const why = skipReason(l);
      if (why) { res.skipped++; if (!dryRun) await deps.store.markSkipped(l, why); continue; }
      const at = parseAccountTime(l.created, opt.timeZone);
      if (!at) { res.review++; if (!dryRun && await deps.store.claim(l, runId)) await deps.store.finish(l, runId, "needs_review", "Google's lead time couldn't be read"); continue; }
      if (at.getTime() > settledBefore) { res.deferred++; continue; }
      if (todo.length >= maxLeads) { res.deferred++; capped = true; continue; }
      todo.push(l);
    }

    let convos = new Map<string, LsaConversation[]>();
    const cq = opt.withConversations === false || writeMode === "off" && !dryRun ? null : conversationsQuery(todo.map((l) => l.resourceName));
    if (cq) {
      try { convos = parseConversationRows(await deps.ads(cq)); }
      catch (e) { res.conversationsError = msg(e); }
    }

    for (const lead of todo) {
      const contact = buildContact(lead, opt.config);
      const tags = tagsFor(lead, opt.config);
      const note = buildNote(lead, convos.get(lead.resourceName) ?? []);
      if (dryRun) { res.previews.push({ leadId: lead.id, contact, tags, note }); continue; }
      if (clock() > stopAt) { res.deferred++; capped = true; continue; }
      const prog = await deps.store.claim(lead, runId);
      if (!prog) { res.already++; continue; }

      /** One GoHighLevel write: marked in flight first, cleared + recorded only on a confirmed answer. */
      const write = async <T,>(step: Step, f: () => Promise<T>, done: (r: T) => Partial<Progress>) => {
        await deps.store.saveProgress(lead, runId, { inflight: step });
        let r: T;
        try { r = await withRateLimitRetry(f, sleep); }
        catch (e) {
          if (writeOutcome(e) === "uncertain") throw new Uncertain(step, msg(e));
          await deps.store.saveProgress(lead, runId, { inflight: null }); // GoHighLevel said it saved nothing
          throw e;
        }
        await deps.store.saveProgress(lead, runId, { inflight: null, ...done(r) });
        return r;
      };

      try {
        if (prog.inflight) throw new Uncertain(prog.inflight, "an earlier run stopped before GoHighLevel answered");
        let contactId = prog.ghlContactId;
        if (!contactId) {
          const phone = normalizePhone(lead.phone), email = lead.email || null;
          const found = await read(() => deps.ghl.findContacts({ phone, email }));
          if (found.byPhone && found.byEmail && found.byPhone !== found.byEmail) throw new Review("phone and email match two different GoHighLevel contacts");
          const existing = found.byPhone ?? found.byEmail;
          // Already in GoHighLevel: never touched. Not a certain match either (could be someone else in the household).
          if (existing) { await deps.store.finish(lead, runId, "in_ghl", "already in GoHighLevel, left unchanged", existing); res.inGhl++; continue; }
          const customers = await deps.crm({ phone, email });
          if (customers > 0) throw new Review(`not in GoHighLevel, but ${customers === 1 ? "a RyzeOS customer has" : `${customers} RyzeOS customers have`} this phone or email`);
          if (writeMode === "off") { await deps.store.finish(lead, runId, "missing_in_ghl", "not in GoHighLevel (review mode: nothing created)"); res.missing++; continue; }
          contactId = (await write("create", () => deps.ghl.createContact(contact), (r) => ({ ghlContactId: r.contactId, owned: true }))).contactId;
          if (!contactId) throw new Uncertain("create", "GoHighLevel answered without a contact id");
        }
        if (!prog.owned && prog.ghlContactId) throw new Review("contact on record wasn't created by this sync");
        if (!prog.tagsAdded) await write("tags", () => deps.ghl.addTags(contactId!, tags), () => ({ tagsAdded: true }));
        if (!prog.noteAdded) await write("note", () => deps.ghl.addNote(contactId!, note), () => ({ noteAdded: true }));
        await deps.store.finish(lead, runId, "synced", "created by this sync", contactId);
        res.synced++;
      } catch (e) {
        if (e instanceof Uncertain || e instanceof Review) {
          res.review++;
          await deps.store.finish(lead, runId, "needs_review", e.message, prog.ghlContactId);
          continue;
        }
        const gaveUp = prog.attempts >= MAX_ATTEMPTS;
        if (gaveUp) res.gaveUp++; else res.failed++;
        res.errors.push({ leadId: lead.id, error: msg(e) });
        await deps.store.markFailed(lead, runId, msg(e), gaveUp);
      }
    }

    if (!dryRun && res.failed === 0 && !capped) await deps.store.setLastRun(new Date(settledBefore));
    return res;
  } finally {
    if (!dryRun) await deps.store.releaseLock(runId);
  }
}
