/**
 * One LSA → GoHighLevel sync run, with everything outside passed in (Google Ads search, GoHighLevel, RyzeOS customer
 * lookup, the dedupe store, the clock). server.ts wires the real ones; the tests pass fakes and fixture rows.
 *
 * REVIEW MODE (writeMode "off", the only mode server.ts uses): reads Google and looks each settled lead up in GoHighLevel
 * and RyzeOS (reads only), then records what it found: in_ghl (GoHighLevel's search found a contact; it returns one, so
 * other contacts with the same phone/email can't be ruled out), missing_in_ghl (not there: a person should check),
 * needs_review (ambiguous or uncertain). Nothing is written to GoHighLevel: in "off" mode the create / tags / note
 * functions are replaced by ones that throw before calling anything, and write() refuses before it marks anything, so
 * no row in the database (legacy, failed, edited by hand) can lead to a write.
 *
 * Why writes are off (David's reviews, 2026-12-17): GoHighLevel has no Idempotency-Key for creating contacts; the
 * duplicate lookup isn't atomic with a create; upsert replaces tags and overwrites fields; whether re-adding a tag
 * re-fires workflows is unknown. So nothing here can prove a contact is ours or that a retried write is safe.
 *
 * The write path ("create_new") is kept for review and tests only, built so it can never blindly repeat a write:
 *  - each write (create, tags, note) is first recorded as in flight; on success the mark is cleared and the step saved;
 *  - an error that may have been saved (timeout, network, 5xx…) → needs_review, never retried;
 *    only answers that say nothing was saved (HighLevel 400/401/403/404/409/422/429) can be retried;
 *  - Create only (never upsert), and only when lookup found nobody in GoHighLevel and no RyzeOS customer matches;
 *    tags and note only on the contact this same claim's create returned, in the same attempt.
 *
 * Every mode: a lead whose row already records ANY GoHighLevel progress from an earlier attempt (a contact id, owned,
 * tags or note added, a write in flight) → needs_review. Nothing is continued or assumed to be ours from stored state.
 *
 * Every mode:
 *  - one run at a time (lease lock, renewed before each lead; a run that lost it stops); each lead claimed before
 *    anything, so two runs never handle the same lead; a run that lost a lead's claim (swept as stale and taken by a
 *    newer run) changes nothing more on that row and counts it as "lost";
 *  - stranded leads: rows left pending by a run that died are swept (write in flight → needs_review; none → retry) and
 *    failed leads are re-read from Google by id, so they can't fall out of the time window and be lost;
 *  - phone and email matching two different GoHighLevel contacts → needs_review;
 *  - failed leads Google no longer returns when re-read by id → needs_review (so they don't loop forever);
 *  - Google rows that can't be read are counted and keep the start time from moving (they're read again next run);
 *  - oldest leads first, so retries aren't starved by new leads; settle time before a lead is looked at; first run
 *    doesn't backfill; ≤ maxLeads and ≤ budget per run;
 *  - GoHighLevel lookup answers that aren't a contact id or "none" → needs_review (never read as "not there");
 *  - the start time only moves when nothing failed, nothing was unreadable and nothing was left over.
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
  /** EVERY existing contact id matching this phone / this email (read only; [] when that value is missing). `truncated`
   *  = more matched than were read. */
  findContacts(p: { phone: string | null; email: string | null }): Promise<{ byPhone: string[]; byEmail: string[]; truncated?: boolean }>;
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
  /** Keeps this run's lock fresh. False when another run has taken it (this run must stop). */
  renewLock(runId: string): Promise<boolean>;
  releaseLock(runId: string): Promise<void>;
  /** Of these ids, the finished ones (anything but failed / pending). */
  handled(ids: string[]): Promise<Set<string>>;
  /** Claims the lead for this run. Null when another run holds it or it's finished; else what earlier tries did. */
  claim(lead: LsaLead, runId: string): Promise<Progress | null>;
  /** False when this run no longer holds the lead (nothing saved). Never touches a person's review columns. */
  saveProgress(lead: LsaLead, runId: string, p: Partial<Progress>): Promise<boolean>;
  /** False when this run no longer holds the lead (nothing saved). */
  finish(lead: LsaLead, runId: string, status: FinalStatus, reason: string, contactId?: string | null): Promise<boolean>;
  /** New lead → skipped. A failed row with no GoHighLevel progress → skipped; with progress → needs_review. Anything else untouched. */
  markSkipped(lead: LsaLead, reason: string): Promise<void>;
  markFailed(lead: LsaLead, runId: string, error: string, gaveUp: boolean): Promise<boolean>;
  /** This account's pending rows untouched for staleMs: write in flight → needs_review, else → failed. Returns how many
   *  went to review and this account's failed ids, least recently tried first (to re-read from Google by id). */
  sweep(staleMs: number): Promise<{ toReview: number; retryIds: string[] }>;
  /** Failed rows Google didn't return when re-read by id → needs_review. */
  markUnreadable(ids: string[], reason: string): Promise<number>;
  /** Where the last complete run for THIS account stopped (null: never run for this account; never another account's). */
  lastRun(): Promise<Date | null>;
  /** A complete run checked every lead created from `since` to `at`: records it as this account's coverage. */
  setLastRun(at: Date, since: Date): Promise<void>;
};

export type RunOptions = {
  now?: Date; days?: number | null; dryRun?: boolean; timeZone: string; config: SyncConfig; withConversations?: boolean;
  settleMinutes?: number; maxLeads?: number; writeMode?: WriteMode; runId?: string;
  sleep?: (ms: number) => Promise<void>; budgetMs?: number; clock?: () => number;
};
export type Preview = { leadId: string; contact: ReturnType<typeof buildContact>; tags: string[]; note: string };
export type RunResult = {
  since: Date; found: number; synced: number; inGhl: number; missing: number; review: number; skipped: number; already: number; deferred: number;
  failed: number; gaveUp: number; swept: number; reread: number; lost: number; malformed: number; lockLost: boolean;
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
class LostClaim extends Error { constructor() { super("this run no longer holds the lead"); } }

/** Error text for a write blocked in review mode. */
export const BLOCKED = "review mode: GoHighLevel writes are blocked";
/** The only GoHighLevel functions review mode can reach: lookups. Every write throws before anything is sent. */
export function lookupOnly(g: GhlApi): GhlApi {
  const blocked = async (): Promise<never> => { throw new Error(BLOCKED); };
  return { findContacts: (p) => g.findContacts(p), createContact: blocked, addTags: blocked, addNote: blocked };
}
const hasProgress = (p: Progress) => !!(p.ghlContactId || p.owned || p.tagsAdded || p.noteAdded || p.inflight);
const describe = (p: Progress) => [p.inflight && `a ${p.inflight} write in flight`, p.ghlContactId && `contact ${p.ghlContactId}`, p.owned && "marked as created by this sync",
  p.tagsAdded && "tags added", p.noteAdded && "note added"].filter(Boolean).join(", ");

export async function runSync(deps: { ads: AdsSearch; ghl: GhlApi; crm: CrmLookup; store: LeadStore }, opt: RunOptions): Promise<RunResult> {
  const now = opt.now ?? new Date();
  const dryRun = !!opt.dryRun;
  const writeMode: WriteMode = opt.writeMode === "create_new" ? "create_new" : "off";
  const ghl = writeMode === "create_new" ? deps.ghl : lookupOnly(deps.ghl);
  const runId = opt.runId ?? `run_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`;
  const settleMs = (opt.settleMinutes ?? DEFAULT_SETTLE_MINUTES) * 60_000;
  const maxLeads = opt.maxLeads ?? DEFAULT_MAX_LEADS;
  const sleep = opt.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const read = <T,>(f: () => Promise<T>) => withRateLimitRetry(f, sleep);
  const clock = opt.clock ?? Date.now;
  const stopAt = clock() + (opt.budgetMs ?? 8 * 60_000);
  const since = sinceFor(now, await deps.store.lastRun(), opt.days);
  const res: RunResult = { since, found: 0, synced: 0, inGhl: 0, missing: 0, review: 0, skipped: 0, already: 0, deferred: 0, failed: 0, gaveUp: 0, swept: 0, reread: 0, lost: 0, malformed: 0, lockLost: false,
    errors: [], conversationsError: null, previews: [], dryRun, locked: false, writeMode };

  if (!dryRun && !(await deps.store.acquireLock(runId, 10 * 60_000))) { res.locked = true; return res; }
  try {
    const parse = (rows: unknown) => {
      if (!Array.isArray(rows)) { res.malformed++; return []; }
      const out: LsaLead[] = [];
      for (const r of rows) { const l = parseLeadRow(r); if (l) out.push(l); else res.malformed++; }
      return out;
    };
    const leads = parse(await deps.ads(leadsQuery(since, opt.timeZone)));
    if (!dryRun) {
      // Stranded and failed leads: settle what a dead run left, and re-read failed ones by id wherever they are in time.
      const sw = await deps.store.sweep(STALE_PENDING_MS);
      res.swept = sw.toReview; res.review += sw.toReview;
      const have = new Set(leads.map((l) => l.id));
      const want = sw.retryIds.filter((id) => !have.has(id));
      const q = leadsByIdQuery(want);
      if (q) {
        const before = res.malformed;
        const extra = parse(await deps.ads(q)).filter((l) => want.includes(l.id));
        res.reread = extra.length; leads.push(...extra);
        // Only when the answer was complete and readable: ids Google didn't return go to a person instead of looping.
        if (res.malformed === before) {
          const got = new Set(extra.map((l) => l.id));
          const gone = want.filter((id) => /^\d+$/.test(id) && !got.has(id));
          if (gone.length) res.review += await deps.store.markUnreadable(gone, "Google didn't return this lead when it was looked up again");
        }
      }
    }
    if (res.malformed) res.errors.push({ leadId: "", error: `${res.malformed} Google row(s) couldn't be read` });
    res.found = leads.length;
    const handled = await deps.store.handled(leads.map((l) => l.id));
    const settledBefore = now.getTime() - settleMs;
    const todo: LsaLead[] = [];
    let capped = false;
    // Oldest first (retried leads are older), so new leads can't keep pushing retries past maxLeads.
    const when = (l: LsaLead) => parseAccountTime(l.created, opt.timeZone)?.getTime() ?? -Infinity;
    leads.sort((a, b) => when(a) - when(b));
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
      if (res.lockLost || !(await deps.store.renewLock(runId))) { res.lockLost = true; res.deferred++; capped = true; continue; }
      const prog = await deps.store.claim(lead, runId);
      if (!prog) { res.already++; continue; }
      const save = async (p: Partial<Progress>) => { if (!(await deps.store.saveProgress(lead, runId, p))) throw new LostClaim(); };
      const end = async (status: FinalStatus, reason: string, contactId?: string | null) => { if (!(await deps.store.finish(lead, runId, status, reason, contactId))) throw new LostClaim(); };

      /** One GoHighLevel write: refused outside create_new; marked in flight first, cleared + recorded only on a confirmed answer. */
      const write = async <T,>(step: Step, f: () => Promise<T>, done: (r: T) => Partial<Progress>) => {
        if (writeMode !== "create_new") throw new Review(`${BLOCKED} (${step})`);
        await save({ inflight: step });
        let r: T;
        try { r = await withRateLimitRetry(f, sleep); }
        catch (e) {
          if (writeOutcome(e) === "uncertain") throw new Uncertain(step, msg(e));
          await save({ inflight: null }); // GoHighLevel said it saved nothing
          throw e;
        }
        await save({ inflight: null, ...done(r) });
        return r;
      };

      try {
        // Stored progress is never continued or trusted (legacy rows, a write-enabled build, hand edits): a person decides.
        if (hasProgress(prog)) throw new Review(`an earlier attempt recorded GoHighLevel progress (${describe(prog)}); not continued automatically`);
        const phone = normalizePhone(lead.phone), email = lead.email || null;
        const raw = await read(() => ghl.findContacts({ phone, email })) as unknown;
        const ids = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim()) ? [...new Set(v as string[])] : undefined;
        const byPhone = ids((raw as { byPhone?: unknown } | null)?.byPhone), byEmail = ids((raw as { byEmail?: unknown } | null)?.byEmail);
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || !byPhone || !byEmail) throw new Review("GoHighLevel's lookup answer couldn't be read");
        if ((raw as { truncated?: unknown }).truncated === true) throw new Review("more GoHighLevel contacts match this phone/email than could be read");
        const all = [...new Set([...byPhone, ...byEmail])];
        // Every matching contact is read (GoHighLevel's full lookup, not the one-result duplicate search), so two or more
        // means duplicates already exist in GoHighLevel or the phone and email belong to different contacts: a person decides.
        if (byPhone.length > 1 || byEmail.length > 1) throw new Review(`${Math.max(byPhone.length, byEmail.length)} GoHighLevel contacts share this ${byPhone.length > 1 ? "phone" : "email"} (possible duplicates)`);
        if (all.length > 1) throw new Review("phone and email match two different GoHighLevel contacts");
        // Exactly one: never touched. Still not proof it's this person (household phones), and only true at lookup time.
        if (all.length === 1) { await end("in_ghl", "exactly one GoHighLevel contact has this phone/email (left unchanged)", all[0]); res.inGhl++; continue; }
        const customers = await deps.crm({ phone, email });
        if (customers > 0) throw new Review(`not in GoHighLevel, but ${customers === 1 ? "a RyzeOS customer has" : `${customers} RyzeOS customers have`} this phone or email`);
        if (writeMode !== "create_new") { await end("missing_in_ghl", "not in GoHighLevel (review mode: nothing created)"); res.missing++; continue; }
        const contactId = (await write("create", () => ghl.createContact(contact), (r) => ({ ghlContactId: r.contactId, owned: true }))).contactId;
        if (!contactId) throw new Uncertain("create", "GoHighLevel answered without a contact id");
        await write("tags", () => ghl.addTags(contactId, tags), () => ({ tagsAdded: true }));
        await write("note", () => ghl.addNote(contactId, note), () => ({ noteAdded: true }));
        await end("synced", "created by this sync", contactId);
        res.synced++;
      } catch (e) {
        if (e instanceof LostClaim) { res.lost++; res.errors.push({ leadId: lead.id, error: e.message }); continue; }
        try {
          if (e instanceof Uncertain || e instanceof Review) {
            if (!(await deps.store.finish(lead, runId, "needs_review", e.message, prog.ghlContactId))) { res.lost++; continue; }
            res.review++;
            continue;
          }
          const gaveUp = prog.attempts >= MAX_ATTEMPTS;
          res.errors.push({ leadId: lead.id, error: msg(e) });
          if (!(await deps.store.markFailed(lead, runId, msg(e), gaveUp))) { res.lost++; continue; }
          if (gaveUp) res.gaveUp++; else res.failed++;
        } catch (e2) { if (e2 instanceof LostClaim) res.lost++; else throw e2; }
      }
    }

    if (!dryRun && res.failed === 0 && res.malformed === 0 && res.lost === 0 && !capped) await deps.store.setLastRun(new Date(settledBefore), since);
    return res;
  } finally {
    if (!dryRun) await deps.store.releaseLock(runId);
  }
}
