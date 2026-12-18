/**
 * One LSA → GoHighLevel sync run, with everything outside passed in (Google Ads search, GoHighLevel calls, the
 * dedupe store, the clock). server.ts wires the real ones; the tests pass fakes and fixture rows. No database or network here.
 *
 * Safety rules (David's review, 2026-12-17), each covered by a test:
 *  - One run at a time: a lease lock; a second run that starts while one is going does nothing.
 *  - Each lead is claimed (with this run's id) before anything is sent, so two runs never send the same lead.
 *  - Settle time: a lead is only handled once it's `settleMinutes` old, so the existing LSA → GoHighLevel path has
 *    time to make its contact first; then this sync sees the contact and leaves it alone.
 *  - Contact already in GoHighLevel (found by phone/email lookup, or upsert says it wasn't new): nothing is changed on
 *    it, no tags (tags start workflows/texts), no opportunity. Optional existingContact "note" only adds the details note,
 *    and stays off until the live workflows are checked (a "note added" workflow could fire).
 *  - New contact: upsert WITHOUT tags (GoHighLevel's upsert replaces all tags), then the additive Add Tags call,
 *    then the note, then the opportunity (if a pipeline is set). Each step is saved, so a retry resumes after the
 *    last finished step and never creates or tags the contact twice.
 *  - Phone and email pointing at two different GoHighLevel contacts: not sent, marked needs_review.
 *  - GoHighLevel rate limit (429): waits and tries again (2 s, 5 s, 15 s); other errors fail the lead, which is retried
 *    next run, up to MAX_ATTEMPTS, then given up (shown in Settings) so one bad lead can't block the rest.
 *  - The start time only moves forward when nothing failed (given-up leads don't hold it back), and only to the settle
 *    cutoff, so leads still settling are read again next run.
 *  - At most `maxLeads` per run; when the limit is hit the start time doesn't move, so the rest come next run.
 *  - A lead whose time Google sends in a form we can't read is marked needs_review, never silently dropped.
 * dryRun: reads Google only, builds the payloads, writes nothing anywhere and calls nothing in GoHighLevel.
 */
import { buildContact, buildNote, buildOpportunity, conversationsQuery, leadsQuery, normalizePhone, parseAccountTime, parseConversationRows, parseLeadRow, sinceFor, skipReason, tagsFor,
  type LsaConversation, type LsaLead, type SyncConfig } from "./core";

export const MAX_ATTEMPTS = 5;
export const DEFAULT_SETTLE_MINUTES = 15;
export const DEFAULT_MAX_LEADS = 50;
export const RETRY_WAITS_MS = [2_000, 5_000, 15_000];

export type GhlApi = {
  /** Existing contact ids for this phone / email (read only). */
  findContacts(p: { phone: string | null; email: string | null }): Promise<{ byPhone: string | null; byEmail: string | null }>;
  upsertContact(body: ReturnType<typeof buildContact>): Promise<{ contactId: string; isNew: boolean }>;
  addTags(contactId: string, tags: string[]): Promise<void>;
  addNote(contactId: string, body: string): Promise<void>;
  createOpportunity(body: NonNullable<ReturnType<typeof buildOpportunity>>): Promise<void>;
};
export type AdsSearch = (query: string) => Promise<unknown[]>;

/** What's already been done for a lead (so a retry resumes instead of repeating). */
export type Progress = { ghlContactId: string | null; ghlNew: boolean; tagsAdded: boolean; noteAdded: boolean; opportunity: boolean; attempts: number };
export type FinalStatus = "synced" | "exists_in_ghl" | "needs_review";
export type LeadStore = {
  /** One run at a time. False when another run holds a fresh lock. */
  acquireLock(runId: string, ttlMs: number): Promise<boolean>;
  releaseLock(runId: string): Promise<void>;
  /** Of these LSA lead ids, the ones finished (synced, skipped, exists_in_ghl, needs_review, gave_up). Failed ones come back. */
  handled(ids: string[]): Promise<Set<string>>;
  /** Claims the lead for this run. Null when another run holds it or it's finished; else what earlier tries already did. */
  claim(lead: LsaLead, runId: string): Promise<Progress | null>;
  saveProgress(lead: LsaLead, runId: string, p: Partial<Progress>): Promise<void>;
  finish(lead: LsaLead, runId: string, status: FinalStatus, reason?: string): Promise<void>;
  markSkipped(lead: LsaLead, reason: string): Promise<void>;
  /** Records the error. gaveUp = MAX_ATTEMPTS reached: not retried again. */
  markFailed(lead: LsaLead, runId: string, error: string, gaveUp: boolean): Promise<void>;
  lastRun(): Promise<Date | null>;
  setLastRun(at: Date): Promise<void>;
};

export type RunOptions = {
  now?: Date; days?: number | null; dryRun?: boolean; timeZone: string; config: SyncConfig; withConversations?: boolean;
  settleMinutes?: number; maxLeads?: number; existingContact?: "skip" | "note"; runId?: string;
  sleep?: (ms: number) => Promise<void>;
  /** Stops starting new leads after this long (default 8 min, inside the 10-minute run lock). */
  budgetMs?: number; clock?: () => number;
};
export type Preview = { leadId: string; contact: ReturnType<typeof buildContact>; tags: string[]; note: string; opportunity: boolean };
export type RunResult = {
  since: Date; found: number; synced: number; existing: number; review: number; skipped: number; already: number; deferred: number; failed: number; gaveUp: number;
  errors: { leadId: string; error: string }[]; conversationsError: string | null; previews: Preview[]; dryRun: boolean; locked: boolean;
};

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);
const isRateLimit = (e: unknown) => /\b429\b|too many requests|rate limit/i.test(msg(e));

/** Calls `f`, waiting and retrying only on a rate limit. */
export async function withRateLimitRetry<T>(f: () => Promise<T>, sleep: (ms: number) => Promise<void>, waits = RETRY_WAITS_MS): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); }
    catch (e) { if (!isRateLimit(e) || i >= waits.length) throw e; await sleep(waits[i]); }
  }
}

export async function runSync(deps: { ads: AdsSearch; ghl: GhlApi; store: LeadStore }, opt: RunOptions): Promise<RunResult> {
  const now = opt.now ?? new Date();
  const dryRun = !!opt.dryRun;
  const runId = opt.runId ?? `run_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`;
  const settleMs = (opt.settleMinutes ?? DEFAULT_SETTLE_MINUTES) * 60_000;
  const maxLeads = opt.maxLeads ?? DEFAULT_MAX_LEADS;
  const sleep = opt.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const call = <T,>(f: () => Promise<T>) => withRateLimitRetry(f, sleep);
  const clock = opt.clock ?? Date.now;
  const stopAt = clock() + (opt.budgetMs ?? 8 * 60_000);
  const since = sinceFor(now, await deps.store.lastRun(), opt.days);
  const res: RunResult = { since, found: 0, synced: 0, existing: 0, review: 0, skipped: 0, already: 0, deferred: 0, failed: 0, gaveUp: 0, errors: [], conversationsError: null, previews: [], dryRun, locked: false };

  if (!dryRun && !(await deps.store.acquireLock(runId, 10 * 60_000))) { res.locked = true; return res; }
  try {
    const leads = (await deps.ads(leadsQuery(since, opt.timeZone))).map(parseLeadRow).filter((l): l is LsaLead => !!l);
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
      // Too new: next run (the start time below never passes it).
      if (at.getTime() > settledBefore) { res.deferred++; continue; }
      // Over the per-run limit: next run, and the start time doesn't move so it's still in the window.
      if (todo.length >= maxLeads) { res.deferred++; capped = true; continue; }
      todo.push(l);
    }

    let convos = new Map<string, LsaConversation[]>();
    const q = opt.withConversations === false ? null : conversationsQuery(todo.map((l) => l.resourceName));
    if (q) {
      try { convos = parseConversationRows(await deps.ads(q)); }
      catch (e) { res.conversationsError = msg(e); } // nice-to-have, same as the script
    }

    for (const lead of todo) {
      const contact = buildContact(lead, opt.config);
      const tags = tagsFor(lead, opt.config);
      const note = buildNote(lead, convos.get(lead.resourceName) ?? []);
      if (dryRun) {
        res.previews.push({ leadId: lead.id, contact, tags, note, opportunity: !!buildOpportunity(lead, "(new contact)", opt.config) });
        continue;
      }
      if (clock() > stopAt) { res.deferred++; capped = true; continue; } // out of time: the rest come next run
      const prog = await deps.store.claim(lead, runId);
      if (!prog) { res.already++; continue; }
      try {
        let contactId = prog.ghlContactId;
        let isNew = prog.ghlNew;
        if (!contactId) {
          const found = await call(() => deps.ghl.findContacts({ phone: normalizePhone(lead.phone), email: lead.email || null }));
          if (found.byPhone && found.byEmail && found.byPhone !== found.byEmail) {
            await deps.store.finish(lead, runId, "needs_review", "phone and email match two different GoHighLevel contacts");
            res.review++; continue;
          }
          const existingId = found.byPhone ?? found.byEmail;
          if (existingId) {
            await leaveExisting(existingId);
            continue;
          }
          const up = await call(() => deps.ghl.upsertContact(contact));
          if (!up.contactId) throw new Error("GoHighLevel didn't return a contact id");
          contactId = up.contactId; isNew = up.isNew;
          await deps.store.saveProgress(lead, runId, { ghlContactId: contactId, ghlNew: isNew });
          if (!isNew) { await leaveExisting(contactId); continue; } // appeared between the lookup and the upsert
        }
        if (!isNew) { await leaveExisting(contactId); continue; }
        if (!prog.tagsAdded) { await call(() => deps.ghl.addTags(contactId!, tags)); await deps.store.saveProgress(lead, runId, { tagsAdded: true }); }
        if (!prog.noteAdded) { await call(() => deps.ghl.addNote(contactId!, note)); await deps.store.saveProgress(lead, runId, { noteAdded: true }); }
        const opp = buildOpportunity(lead, contactId, opt.config);
        if (opp && !prog.opportunity) { await call(() => deps.ghl.createOpportunity(opp)); await deps.store.saveProgress(lead, runId, { opportunity: true }); }
        await deps.store.finish(lead, runId, "synced");
        res.synced++;
      } catch (e) {
        const gaveUp = prog.attempts >= MAX_ATTEMPTS;
        if (gaveUp) res.gaveUp++; else res.failed++;
        res.errors.push({ leadId: lead.id, error: msg(e) });
        await deps.store.markFailed(lead, runId, msg(e), gaveUp);
      }

      /** The contact was already in GoHighLevel: no tags, no opportunity, no field changes. Optionally just the note. */
      async function leaveExisting(id: string) {
        if (opt.existingContact === "note" && !prog!.noteAdded) {
          await call(() => deps.ghl.addNote(id, note));
          await deps.store.saveProgress(lead, runId, { ghlContactId: id, noteAdded: true });
        }
        await deps.store.finish(lead, runId, "exists_in_ghl", opt.existingContact === "note" ? "note added only" : "left unchanged");
        res.existing++;
      }
    }

    // Next run starts from (settled cutoff − overlap): deferred leads are still inside its window.
    if (!dryRun && res.failed === 0 && !capped) await deps.store.setLastRun(new Date(settledBefore));
    return res;
  } finally {
    if (!dryRun) await deps.store.releaseLock(runId);
  }
}
