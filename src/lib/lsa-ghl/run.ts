/**
 * One LSA → GoHighLevel sync run, with everything outside passed in (Google Ads search, GoHighLevel calls, the
 * dedupe store). server.ts wires the real ones; the tests pass fakes and fixture rows. No database or network here.
 *
 * Order per run (same as lsa_to_ghl.py):
 *   1. leads created since (last good run − 1 h), or a backfill of N days;
 *   2. drop leads already handled (store) and WIPED_OUT / DISABLED / no phone+email (recorded as skipped);
 *   3. conversations for the rest (optional; a failure here doesn't stop the run);
 *   4. per lead: claim it in the store (so two runs never send the same lead), upsert contact, add note,
 *      opportunity only for a NEW contact when a pipeline + stage are set; mark synced, or failed to retry next run;
 *   5. the "last run" time only moves forward when nothing failed.
 * dryRun: reads Google, builds the payloads, writes nothing anywhere (no GoHighLevel calls, no store writes).
 */
import { buildContact, buildNote, buildOpportunity, conversationsQuery, leadsQuery, parseConversationRows, parseLeadRow, sinceFor, skipReason, type LsaConversation, type LsaLead, type SyncConfig } from "./core";

export type AdsSearch = (query: string) => Promise<unknown[]>;
export type GhlApi = {
  upsertContact(body: ReturnType<typeof buildContact>): Promise<{ contactId: string; isNew: boolean }>;
  addNote(contactId: string, body: string): Promise<void>;
  createOpportunity(body: NonNullable<ReturnType<typeof buildOpportunity>>): Promise<void>;
};
export type LeadStore = {
  /** Of these LSA lead ids, the ones already synced or skipped (failed ones are retried). */
  handled(ids: string[]): Promise<Set<string>>;
  /** Marks the lead as being sent by this run. False when another run already holds it or it's done. */
  claim(lead: LsaLead): Promise<boolean>;
  markSynced(lead: LsaLead, r: { ghlContactId: string; ghlNew: boolean; opportunity: boolean }): Promise<void>;
  markSkipped(lead: LsaLead, reason: string): Promise<void>;
  markFailed(lead: LsaLead, error: string): Promise<void>;
  lastRun(): Promise<Date | null>;
  setLastRun(at: Date): Promise<void>;
};

export type RunOptions = { now?: Date; days?: number | null; dryRun?: boolean; timeZone: string; config: SyncConfig; withConversations?: boolean };
export type Preview = { leadId: string; contact: ReturnType<typeof buildContact>; note: string; opportunity: boolean };
export type RunResult = {
  since: Date; found: number; synced: number; skipped: number; already: number; failed: number;
  errors: { leadId: string; error: string }[]; conversationsError: string | null; previews: Preview[]; dryRun: boolean;
};

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

export async function runSync(deps: { ads: AdsSearch; ghl: GhlApi; store: LeadStore }, opt: RunOptions): Promise<RunResult> {
  const now = opt.now ?? new Date();
  const dryRun = !!opt.dryRun;
  const since = sinceFor(now, await deps.store.lastRun(), opt.days);
  const leads = (await deps.ads(leadsQuery(since, opt.timeZone))).map(parseLeadRow).filter((l): l is LsaLead => !!l);
  const res: RunResult = { since, found: leads.length, synced: 0, skipped: 0, already: 0, failed: 0, errors: [], conversationsError: null, previews: [], dryRun };

  const handled = await deps.store.handled(leads.map((l) => l.id));
  const todo: LsaLead[] = [];
  for (const l of leads) {
    if (handled.has(l.id)) { res.already++; continue; }
    const why = skipReason(l);
    if (why) { res.skipped++; if (!dryRun) await deps.store.markSkipped(l, why); continue; }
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
    const note = buildNote(lead, convos.get(lead.resourceName) ?? []);
    if (dryRun) {
      res.previews.push({ leadId: lead.id, contact, note, opportunity: !!buildOpportunity(lead, "(new contact)", opt.config) });
      continue;
    }
    if (!(await deps.store.claim(lead))) { res.already++; continue; }
    try {
      const { contactId, isNew } = await deps.ghl.upsertContact(contact);
      if (!contactId) throw new Error("GoHighLevel didn't return a contact id");
      await deps.ghl.addNote(contactId, note);
      const opp = isNew ? buildOpportunity(lead, contactId, opt.config) : null;
      if (opp) await deps.ghl.createOpportunity(opp);
      await deps.store.markSynced(lead, { ghlContactId: contactId, ghlNew: isNew, opportunity: !!opp });
      res.synced++;
    } catch (e) {
      res.failed++;
      res.errors.push({ leadId: lead.id, error: msg(e) });
      await deps.store.markFailed(lead, msg(e));
    }
  }

  if (!dryRun && res.failed === 0) await deps.store.setLastRun(now);
  return res;
}
