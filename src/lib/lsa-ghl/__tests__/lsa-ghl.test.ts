/**
 * LSA → GoHighLevel sync tests. Fixtures only: no Google, no GoHighLevel, no database. Run: npm run test:lsa
 * The fake GoHighLevel below behaves like the real API where it matters for safety: upsert matches on phone/email and
 * REPLACES tags if given; Add Tags is additive; lookups find existing contacts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildContact, buildNote, conversationsQuery, DEFAULT_SOURCE, DEFAULT_TAGS, gaqlDateTime, leadsQuery, normalizePhone, parseAccountTime, parseConversationRows, parseLeadRow, sinceFor, skipReason, splitName, tagsFor, typeTag, type LsaLead, type SyncConfig } from "../core";
import { MAX_ATTEMPTS, runSync, withRateLimitRetry, type GhlApi, type LeadStore, type Progress, type RunOptions } from "../run";

const fx = (f: string) => (JSON.parse(readFileSync(join(__dirname, "fixtures", f), "utf8")) as { results: unknown[] }).results;
const LEADS = fx("leads.json");
const CONVOS = fx("conversations.json");
const CFG: SyncConfig = { locationId: "loc_test", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE };
const TZ = "America/Phoenix";
const NOW = new Date("2026-12-17T05:00:00Z"); // 10:00 PM Dec 16 in Arizona
const BACKFILL = { days: 2 }; // fixture leads are from Dec 16; a first run alone doesn't backfill
const lead = (id: string) => LEADS.map(parseLeadRow).find((l) => l?.id === id)!;
const SENDABLE = ["9001", "9002", "9004"]; // 9003/9006 bad status, 9005 no contact, 9007 too new
const noSleep = async () => {};

// ── Fakes ────────────────────────────────────────────────────────────────────────────────────────────────────
type Row = Progress & { status: string; claimedBy: string | null; reason?: string; error?: string };
function fakeStore(opts: { lastRun?: Date | null; lockHeld?: boolean } = {}) {
  const rows = new Map<string, Row>();
  let last = opts.lastRun ?? null;
  let lock: string | null = opts.lockHeld ? "other-run" : null;
  const DONE = ["synced", "skipped", "exists_in_ghl", "needs_review", "gave_up"];
  const mine = (l: LsaLead, runId: string) => { const r = rows.get(l.id); return r && r.claimedBy === runId && r.status === "pending" ? r : null; };
  const store: LeadStore & { rows: typeof rows; last: () => Date | null; lock: () => string | null } = {
    rows, last: () => last, lock: () => lock,
    async acquireLock(runId) { if (lock) return false; lock = runId; return true; },
    async releaseLock(runId) { if (lock === runId) lock = null; },
    async handled(ids) { return new Set(ids.filter((id) => DONE.includes(rows.get(id)?.status ?? ""))); },
    async claim(l, runId) {
      const r = rows.get(l.id);
      if (!r) { const n: Row = { status: "pending", claimedBy: runId, ghlContactId: null, ghlNew: false, tagsAdded: false, noteAdded: false, opportunity: false, attempts: 1 }; rows.set(l.id, n); return { ...n }; }
      if (r.status !== "failed") return null;
      Object.assign(r, { status: "pending", claimedBy: runId, attempts: r.attempts + 1 }); return { ...r };
    },
    async saveProgress(l, runId, p) { const r = mine(l, runId); if (!r) throw new Error("lost claim"); Object.assign(r, p); },
    async finish(l, runId, status, reason) { const r = mine(l, runId); if (r) Object.assign(r, { status, reason, claimedBy: null }); },
    async markSkipped(l, reason) { if (!rows.has(l.id)) rows.set(l.id, { status: "skipped", reason, claimedBy: null, ghlContactId: null, ghlNew: false, tagsAdded: false, noteAdded: false, opportunity: false, attempts: 0 }); },
    async markFailed(l, runId, error, gaveUp) { const r = mine(l, runId); if (r) Object.assign(r, { status: gaveUp ? "gave_up" : "failed", error, claimedBy: null }); },
    async lastRun() { return last; },
    async setLastRun(at) { last = at; },
  };
  return store;
}

type Contact = { id: string; phone?: string; email?: string; firstName?: string; source?: string; tags: string[] };
function fakeGhl(opts: { existing?: Contact[]; fail?: { op: string; times?: number; error?: string }; raceOn?: string } = {}) {
  const contacts: Contact[] = (opts.existing ?? []).map((c) => ({ ...c, tags: [...c.tags] }));
  const calls: { op: string; arg: unknown }[] = [];
  const notes: { contactId: string; body: string }[] = [];
  let failLeft = opts.fail?.times ?? (opts.fail ? Infinity : 0);
  let n = 0;
  const maybeFail = (op: string) => { if (opts.fail?.op === op && failLeft > 0) { failLeft--; throw new Error(opts.fail.error ?? "HighLevel 500: boom"); } };
  const ghl: GhlApi = {
    async findContacts(p) {
      calls.push({ op: "find", arg: p }); maybeFail("find");
      return { byPhone: (p.phone && contacts.find((c) => c.phone === p.phone)?.id) || null, byEmail: (p.email && contacts.find((c) => c.email === p.email)?.id) || null };
    },
    async upsertContact(body) {
      calls.push({ op: "upsert", arg: body }); maybeFail("upsert");
      // The existing path makes the contact between our lookup and our upsert.
      if (opts.raceOn && body.phone === opts.raceOn && !contacts.some((c) => c.phone === body.phone)) contacts.push({ id: "native", phone: body.phone, tags: ["lsa lead", "from native"] });
      const hit = contacts.find((c) => (body.phone && c.phone === body.phone) || (body.email && c.email === body.email));
      const b = body as Partial<Contact>;
      if (hit) { Object.assign(hit, { ...b, tags: b.tags ?? hit.tags }); return { contactId: hit.id, isNew: false }; } // real upsert REPLACES tags if sent
      const c: Contact = { id: `c${++n}`, ...b, tags: b.tags ?? [] }; contacts.push(c); return { contactId: c.id, isNew: true };
    },
    async addTags(id, tags) { calls.push({ op: "tags", arg: { id, tags } }); maybeFail("tags"); const c = contacts.find((x) => x.id === id)!; c.tags = [...new Set([...c.tags, ...tags])]; },
    async addNote(id, body) { calls.push({ op: "note", arg: { id } }); maybeFail("note"); notes.push({ contactId: id, body }); },
    async createOpportunity(body) { calls.push({ op: "opportunity", arg: body }); maybeFail("opportunity"); },
  };
  const count = (op: string) => calls.filter((c) => c.op === op).length;
  return { ghl, calls, contacts, notes, count };
}
function fakeAds(opts: { failConvos?: boolean; rows?: unknown[] } = {}) {
  const queries: string[] = [];
  return { queries, ads: async (q: string) => {
    queries.push(q);
    if (q.includes("FROM local_services_lead_conversation")) { if (opts.failConvos) throw new Error("PERMISSION_DENIED"); return CONVOS; }
    return opts.rows ?? LEADS;
  } };
}
const opts = (o: Partial<RunOptions> = {}): RunOptions => ({ now: NOW, timeZone: TZ, config: CFG, sleep: noSleep, ...BACKFILL, ...o });

// ── Pure helpers ────────────────────────────────────────────────────────────────────────────────────────────
test("parses REST rows (camelCase, int64 as strings)", () => {
  const l = lead("9001");
  assert.equal(l.type, "PHONE_CALL");
  assert.equal(l.charged, true);
  assert.equal(lead("9004").creditState, "CREDITED");
  assert.equal(parseLeadRow({}), null);
});

test("phone, names and tags match the Python script", () => {
  assert.equal(normalizePhone("(480) 555-0101"), "+14805550101");
  assert.equal(normalizePhone(""), null);
  assert.deepEqual(splitName("JANE q. tester"), { first: "Jane", last: "Q. Tester" });
  assert.equal(typeTag("PHONE_CALL"), "lsa phone call");
  // GoHighLevel workflows trigger on these exact tags: changing them needs David's OK.
  assert.deepEqual(tagsFor(lead("9004"), CFG), ["lsa lead", "google lsa", "ryze", "lsa booking"]);
  assert.equal(DEFAULT_SOURCE, "Google LSA");
});

test("skips wiped out, disabled and no-contact leads", () => {
  assert.equal(skipReason(lead("9003")), "status");
  assert.equal(skipReason(lead("9006")), "status");
  assert.equal(skipReason(lead("9005")), "no_contact");
  assert.equal(skipReason(lead("9002")), null);
});

test("upsert body never carries tags or a placeholder name (upsert would overwrite them on an existing contact)", () => {
  assert.deepEqual(buildContact(lead("9001"), CFG), { locationId: "loc_test", firstName: "Jane", lastName: "Q. Tester", source: "Google LSA", phone: "+14805550101" });
  const noName = buildContact(lead("9002"), CFG);
  assert.equal("tags" in noName, false);
  assert.equal("firstName" in noName, false);
  assert.equal("lastName" in noName, false);
});

test("note: calls, messages, charged + credit, never a dollar amount", () => {
  const c = parseConversationRows(CONVOS);
  const n1 = buildNote(lead("9001"), c.get(lead("9001").resourceName)!);
  assert.match(n1, /📞 Call 2026-12-16 09:15:00 \(125s\)/);
  assert.match(n1, /Charged by Google: Yes/);
  const n4 = buildNote(lead("9004"), c.get(lead("9004").resourceName)!);
  assert.match(n4, /Google credit: Credited back/);
  for (const n of [n1, n4]) assert.doesNotMatch(n, /\$/);
});

test("queries: account-time since, safe IN list, SELECT only", () => {
  assert.equal(gaqlDateTime(NOW, TZ), "2026-12-16 22:00:00");
  assert.match(leadsQuery(NOW, TZ), /creation_date_time >= '2026-12-16 22:00:00'/);
  assert.equal(conversationsQuery(["x' OR 1=1 --"]), null);
  assert.match(conversationsQuery(["customers/1/localServicesLeads/2", "customers/1/localServicesLeads/2"])!, /IN \('customers\/1\/localServicesLeads\/2'\)$/);
});

test("since: backfill, last run minus 1 h, first run does NOT backfill", () => {
  assert.equal(sinceFor(NOW, null, 7).toISOString(), "2026-12-10T05:00:00.000Z");
  assert.equal(sinceFor(NOW, new Date("2026-12-17T04:45:00Z")).toISOString(), "2026-12-17T03:45:00.000Z");
  assert.equal(sinceFor(NOW, null).toISOString(), "2026-12-17T04:00:00.000Z");
});

test("account time → real time (Arizona has no daylight saving; New York does)", () => {
  assert.equal(parseAccountTime("2026-12-16 21:50:00", TZ)!.toISOString(), "2026-12-17T04:50:00.000Z");
  assert.equal(parseAccountTime("2026-07-01 12:00:00", "America/New_York")!.toISOString(), "2026-07-01T16:00:00.000Z");
  assert.equal(parseAccountTime("yesterday", TZ), null);
});

test("rate limit: waits and retries 429 only", async () => {
  const waits: number[] = [];
  let n = 0;
  const v = await withRateLimitRetry(async () => { if (n++ < 2) throw new Error("HighLevel 429: Too many requests"); return "ok"; }, async (ms) => { waits.push(ms); });
  assert.equal(v, "ok");
  assert.deepEqual(waits, [2000, 5000]);
  await assert.rejects(withRateLimitRetry(async () => { throw new Error("HighLevel 401: Invalid token"); }, async () => {}), /401/);
});

// ── Whole runs ──────────────────────────────────────────────────────────────────────────────────────────────
test("new leads: contact without tags, then additive tags + note; nothing else", async () => {
  const store = fakeStore(); const g = fakeGhl(); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl: g.ghl, store }, opts());
  assert.deepEqual({ found: r.found, synced: r.synced, skipped: r.skipped, deferred: r.deferred, failed: r.failed }, { found: 7, synced: 3, skipped: 3, deferred: 1, failed: 0 });
  for (const c of g.calls.filter((c) => c.op === "upsert")) assert.equal("tags" in (c.arg as object), false);
  assert.equal(g.count("tags"), 3);
  assert.equal(g.count("note"), 3);
  assert.equal(g.count("opportunity"), 0); // no pipeline set
  assert.deepEqual(g.contacts.find((c) => c.phone === "+14805550104")!.tags, ["lsa lead", "google lsa", "ryze", "lsa booking"]);
  for (const id of SENDABLE) assert.equal(store.rows.get(id)!.status, "synced");
  assert.equal(store.lock(), null); // lock released
});

test("lead already in GoHighLevel (existing path): left completely alone, no tags = no extra workflow or text", async () => {
  const existing: Contact = { id: "old1", phone: "+14805550101", firstName: "Jane", tags: ["meta ad 12", "lsa lead"] };
  const store = fakeStore(); const g = fakeGhl({ existing: [existing] }); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl: g.ghl, store }, opts());
  assert.equal(r.existing, 1);
  assert.equal(r.synced, 2);
  assert.equal(store.rows.get("9001")!.status, "exists_in_ghl");
  assert.ok(!g.calls.some((c) => (c.op === "upsert" && (c.arg as { phone?: string }).phone === "+14805550101") || (c.op !== "find" && JSON.stringify(c.arg).includes("old1"))));
  assert.deepEqual(g.contacts.find((c) => c.id === "old1")!.tags, ["meta ad 12", "lsa lead"]); // untouched
});

test("existing contact with existingContact = note: only the note, still no tags", async () => {
  const store = fakeStore(); const g = fakeGhl({ existing: [{ id: "old1", phone: "+14805550101", tags: ["x"] }] }); const { ads } = fakeAds();
  await runSync({ ads, ghl: g.ghl, store }, opts({ existingContact: "note" }));
  assert.equal(g.notes.filter((n) => n.contactId === "old1").length, 1);
  assert.ok(!g.calls.some((c) => c.op === "tags" && (c.arg as { id: string }).id === "old1"));
});

test("contact appears between lookup and upsert: upsert says not new → no tags, no note", async () => {
  const store = fakeStore(); const g = fakeGhl({ raceOn: "+14805550104" }); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl: g.ghl, store }, opts());
  assert.equal(r.existing, 1);
  assert.equal(store.rows.get("9004")!.status, "exists_in_ghl");
  assert.deepEqual(g.contacts.find((c) => c.id === "native")!.tags, ["lsa lead", "from native"]); // tags kept, not replaced
  assert.ok(!g.calls.some((c) => (c.op === "tags" || c.op === "note") && (c.arg as { id: string }).id === "native"));
});

test("phone and email match two different GoHighLevel contacts: not sent, needs review", async () => {
  const store = fakeStore();
  const g = fakeGhl({ existing: [{ id: "p1", phone: "+14805550104", tags: [] }, { id: "e1", email: "sam@example.com", tags: [] }] });
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts());
  assert.equal(r.review, 1);
  assert.equal(store.rows.get("9004")!.status, "needs_review");
  assert.ok(!g.calls.some((c) => c.op !== "find" && /p1|e1|0104/.test(JSON.stringify(c.arg))));
});

test("settle time: a 10-minute-old lead waits, and the next run still sees it", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  await runSync({ ads, ghl: fakeGhl().ghl, store }, opts());
  assert.equal(store.rows.has("9007"), false);
  assert.equal(store.last()!.toISOString(), "2026-12-17T04:45:00.000Z"); // settle cutoff, not "now"
  const later = new Date("2026-12-17T05:20:00Z");
  const g2 = fakeGhl();
  const r2 = await runSync({ ads, ghl: g2.ghl, store }, opts({ now: later, days: null }));
  assert.match(leadsQuery(sinceFor(later, new Date("2026-12-17T04:45:00Z")), TZ), /2026-12-16 20:45:00/);
  assert.equal(r2.synced, 1);
  assert.equal(store.rows.get("9007")!.status, "synced");
});

test("run twice: nothing is sent again", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  await runSync({ ads, ghl: fakeGhl().ghl, store }, opts());
  const second = fakeGhl();
  const r = await runSync({ ads, ghl: second.ghl, store }, opts({ days: 30 }));
  assert.equal(r.synced, 0);
  assert.equal(second.count("upsert") + second.count("tags") + second.count("note"), 0);
});

test("another run going: this one does nothing", async () => {
  const store = fakeStore({ lockHeld: true }); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts());
  assert.equal(r.locked, true);
  assert.equal(g.calls.length, 0);
  assert.equal(store.lock(), "other-run"); // not released by us
});

test("a lead another run holds isn't sent twice", async () => {
  const store = fakeStore();
  await store.claim(lead("9001"), "other-run");
  const g = fakeGhl();
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts());
  assert.equal(r.synced, 2);
  assert.ok(!g.calls.some((c) => c.op === "upsert" && (c.arg as { phone?: string }).phone === "+14805550101"));
});

test("retry resumes after the last finished step: one contact, one tag call, one note", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  const g = fakeGhl({ fail: { op: "note", times: 1 } });
  const r1 = await runSync({ ads, ghl: g.ghl, store }, opts());
  assert.equal(r1.failed, 1);
  const failedId = [...store.rows].find(([, v]) => v.status === "failed")![0];
  assert.equal(store.rows.get(failedId)!.tagsAdded, true);
  assert.equal(store.last(), null); // start time held back
  const r2 = await runSync({ ads, ghl: g.ghl, store }, opts());
  assert.equal(r2.synced, 1);
  assert.equal(g.count("upsert"), 3); // not 4
  assert.equal(g.count("tags"), 3);
  assert.equal(g.notes.length, 3);
  assert.equal(store.rows.get(failedId)!.status, "synced");
});

test("a lookup error stops that lead (never treated as 'not in GoHighLevel')", async () => {
  const store = fakeStore(); const g = fakeGhl({ fail: { op: "find", times: 1, error: "HighLevel 401: Invalid token" } });
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts());
  assert.equal(r.failed, 1);
  assert.equal(g.count("upsert"), 2);
});

test("gives up after MAX_ATTEMPTS and stops blocking the start time", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  const rows = [LEADS[0]];
  const g = fakeGhl({ fail: { op: "upsert" } });
  let r = await runSync({ ads: fakeAds({ rows }).ads, ghl: g.ghl, store }, opts());
  for (let i = 1; i < MAX_ATTEMPTS; i++) r = await runSync({ ads: fakeAds({ rows }).ads, ghl: g.ghl, store }, opts());
  assert.equal(r.gaveUp, 1);
  assert.equal(store.rows.get("9001")!.status, "gave_up");
  assert.ok(store.last());
  const again = await runSync({ ads: fakeAds({ rows }).ads, ghl: g.ghl, store }, opts());
  assert.equal(again.already, 1);
  void ads;
});

test("per-run limit: the rest wait, and the start time doesn't move past them", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts({ maxLeads: 2 }));
  assert.equal(r.synced, 2);
  assert.equal(store.last(), null);
  const r2 = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts({ maxLeads: 2 }));
  assert.equal(r2.synced, 1);
});

test("time budget: stops starting leads when out of time", async () => {
  let t = 0;
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds().ads, ghl: { ...g.ghl, addNote: async (id, b) => { t += 5 * 60_000; await g.ghl.addNote(id, b); } }, store }, opts({ clock: () => t }));
  assert.equal(r.synced, 2);
  assert.equal(r.deferred, 2); // 1 out of time + 1 too new
  assert.equal(store.last(), null);
});

test("a lead time Google sends that can't be read is flagged, not dropped", async () => {
  const bad = { localServicesLead: { resourceName: "customers/1/localServicesLeads/77", id: "77", leadType: "MESSAGE", leadStatus: "NEW", creationDateTime: "", contactDetails: { phoneNumber: "4805550177" } } };
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds({ rows: [bad] }).ads, ghl: g.ghl, store }, opts());
  assert.equal(r.review, 1);
  assert.equal(store.rows.get("77")!.status, "needs_review");
  assert.equal(g.calls.length, 0);
});

test("opportunity only for contacts this sync created, when pipeline + stage are set", async () => {
  const store = fakeStore(); const g = fakeGhl({ existing: [{ id: "old1", phone: "+14805550104", tags: [] }] });
  await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts({ config: { ...CFG, pipelineId: "p1", stageId: "s1" } }));
  const opps = g.calls.filter((c) => c.op === "opportunity").map((c) => c.arg as { name: string; contactId: string });
  assert.equal(opps.length, 2);
  assert.ok(opps.some((o) => o.name === "Jane Q. Tester - LSA"));
  assert.ok(opps.some((o) => o.name === "LSA lead - LSA")); // email-only lead, no name
  assert.ok(!opps.some((o) => o.contactId === "old1"));
});

test("dry run: builds payloads, calls nothing, writes nothing, takes no lock", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, store }, opts({ dryRun: true }));
  assert.equal(r.previews.length, 3);
  assert.deepEqual(r.previews[0].tags, ["lsa lead", "google lsa", "ryze", "lsa phone call"]);
  assert.equal(g.calls.length, 0);
  assert.equal(store.rows.size, 0);
  assert.equal(store.last(), null);
  assert.equal(store.lock(), null);
});

test("conversations failing doesn't stop the run", async () => {
  const r = await runSync({ ads: fakeAds({ failConvos: true }).ads, ghl: fakeGhl().ghl, store: fakeStore() }, opts());
  assert.equal(r.synced, 3);
  assert.match(r.conversationsError ?? "", /PERMISSION_DENIED/);
});

test("only read queries are sent to Google", async () => {
  const { ads, queries } = fakeAds();
  await runSync({ ads, ghl: fakeGhl().ghl, store: fakeStore() }, opts());
  for (const q of queries) assert.match(q, /^SELECT\b/);
});
