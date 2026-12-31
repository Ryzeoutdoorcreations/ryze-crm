/**
 * LSA → GoHighLevel sync tests. Fixtures and fakes only: no Google, no GoHighLevel, no database. Run: npm run test:lsa
 * The fake GoHighLevel behaves like the documented API where it matters: duplicates off (Email first, then Phone) so a
 * create for an existing phone/email answers 400 and saves nothing; Add Tags is additive; no idempotency keys.
 * "Lost response" = GoHighLevel saved the write but RyzeOS never got the answer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildContact, buildNote, conversationsQuery, DEFAULT_SOURCE, DEFAULT_TAGS, gaqlDateTime, leadsByIdQuery, leadsQuery, normalizePhone, parseAccountTime, parseConversationRows, parseLeadRow, sinceFor, skipReason, splitName, tagsFor, typeTag, type LsaLead, type SyncConfig } from "../core";
import { BLOCKED, lookupOnly, MAX_ATTEMPTS, runSync, STALE_PENDING_MS, withRateLimitRetry, writeOutcome, type CrmLookup, type GhlApi, type LeadStore, type Progress, type RunOptions } from "../run";

const fx = (f: string) => (JSON.parse(readFileSync(join(__dirname, "fixtures", f), "utf8")) as { results: unknown[] }).results;
const LEADS = fx("leads.json");
const CONVOS = fx("conversations.json");
const CFG: SyncConfig = { locationId: "loc_test", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE };
const TZ = "America/Phoenix";
const NOW = new Date("2026-12-17T05:00:00Z"); // 10:00 PM Dec 16 in Arizona
const lead = (id: string) => LEADS.map(parseLeadRow).find((l) => l?.id === id)!;
const ONE = [LEADS[0]]; // 9001 Jane, +14805550101
const noSleep = async () => {};

// ── Fakes ────────────────────────────────────────────────────────────────────────────────────────────────────
type Row = Progress & { status: string; claimedBy: string | null; reason?: string; error?: string; updatedAt: number };
function fakeStore(clock = { now: NOW.getTime() }, o: { lockHeld?: boolean } = {}) {
  const rows = new Map<string, Row>();
  let last: Date | null = null; let since: Date | null = null;
  let lock: string | null = o.lockHeld ? "other-run" : null;
  const DONE = ["synced", "skipped", "in_ghl", "missing_in_ghl", "needs_review", "gave_up"];
  const mine = (l: LsaLead, r: string) => { const x = rows.get(l.id); return x && x.claimedBy === r && x.status === "pending" ? x : null; };
  const s = {
    rows, clock, crashSaveAfterWrite: 0, crashMarkFailed: false,
    last: () => last, since: () => since, lock: () => lock,
    async acquireLock(id: string) { if (lock) return false; lock = id; return true; },
    async renewLock(id: string) { return lock === id; },
    stealLock(by = "newer-run") { lock = by; },
    async releaseLock(id: string) { if (lock === id) lock = null; },
    async handled(ids: string[]) { return new Set(ids.filter((i) => DONE.includes(rows.get(i)?.status ?? ""))); },
    async claim(l: LsaLead, r: string) {
      const x = rows.get(l.id);
      if (!x) { const n: Row = { status: "pending", claimedBy: r, ghlContactId: null, owned: false, tagsAdded: false, noteAdded: false, inflight: null, attempts: 1, updatedAt: clock.now }; rows.set(l.id, n); return { ...n }; }
      if (x.status !== "failed") return null;
      Object.assign(x, { status: "pending", claimedBy: r, attempts: x.attempts + 1, updatedAt: clock.now }); return { ...x };
    },
    async saveProgress(l: LsaLead, r: string, p: Partial<Progress>) {
      // Simulates the process dying right after a GoHighLevel write, before RyzeOS records the answer.
      if (s.crashSaveAfterWrite > 0 && p.inflight === null && Object.keys(p).length > 1) { s.crashSaveAfterWrite--; throw new Error("CRASH"); }
      const x = mine(l, r); if (!x) return false; Object.assign(x, p, { updatedAt: clock.now }); return true;
    },
    async finish(l: LsaLead, r: string, status: string, reason: string, contactId?: string | null) { const x = mine(l, r); if (!x) return false; Object.assign(x, { status, reason, claimedBy: null, updatedAt: clock.now, ...(contactId ? { ghlContactId: contactId } : {}) }); return true; },
    async markSkipped(l: LsaLead, reason: string) {
      const x = rows.get(l.id);
      if (!x) { rows.set(l.id, { status: "skipped", reason, claimedBy: null, ghlContactId: null, owned: false, tagsAdded: false, noteAdded: false, inflight: null, attempts: 0, updatedAt: clock.now }); return; }
      if (x.status !== "failed") return;
      const prog = x.ghlContactId || x.owned || x.tagsAdded || x.noteAdded || x.inflight;
      Object.assign(x, prog ? { status: "needs_review", reason: `${reason}, but an earlier attempt recorded GoHighLevel progress` } : { status: "skipped", reason }, { claimedBy: null, updatedAt: clock.now });
    },
    async markFailed(l: LsaLead, r: string, error: string, gaveUp: boolean) { if (s.crashMarkFailed) throw new Error("CRASH"); const x = mine(l, r); if (!x) return false; Object.assign(x, { status: gaveUp ? "gave_up" : "failed", error, claimedBy: null, updatedAt: clock.now }); return true; },
    async markUnreadable(ids: string[], reason: string) { let n = 0; for (const id of ids) { const x = rows.get(id); if (x?.status === "failed") { Object.assign(x, { status: "needs_review", reason, updatedAt: clock.now }); n++; } } return n; },
    async sweep(staleMs: number) {
      let toReview = 0;
      for (const x of rows.values()) if (x.status === "pending" && clock.now - x.updatedAt > staleMs) {
        if (x.inflight) { Object.assign(x, { status: "needs_review", reason: "a run stopped during a GoHighLevel write", claimedBy: null }); toReview++; }
        else Object.assign(x, { status: "failed", claimedBy: null });
      }
      return { toReview, retryIds: [...rows].filter(([, x]) => x.status === "failed").sort(([, a], [, b]) => a.updatedAt - b.updatedAt).map(([k]) => k) };
    },
    async lastRun() { return last; },
    async setLastRun(at: Date, from: Date) { last = at; since = from; },
  };
  return s satisfies LeadStore & Record<string, unknown>;
}

type Contact = { id: string; phone?: string; email?: string; firstName?: string; tags: string[] };
type Fail = { op: "find" | "create" | "tags" | "note"; times?: number; error?: string; afterSave?: boolean };
function fakeGhl(o: { existing?: Contact[]; fail?: Fail; beforeCreate?: (c: Contact[]) => void } = {}) {
  const contacts: Contact[] = (o.existing ?? []).map((c) => ({ ...c, tags: [...c.tags] }));
  const calls: { op: string; arg: unknown }[] = [];
  const notes: string[] = [];
  let left = o.fail ? o.fail.times ?? Infinity : 0;
  let n = 0;
  const failNow = (op: string) => o.fail?.op === op && left > 0 && (left--, true);
  const err = () => new Error(o.fail?.error ?? "fetch failed: socket hang up");
  const ghl: GhlApi = {
    async findContacts(p) {
      calls.push({ op: "find", arg: p }); if (failNow("find")) throw err();
      // Like GoHighLevel's full lookup: every matching contact (email case-insensitive), [] when the value is missing.
      return { byPhone: p.phone ? contacts.filter((c) => c.phone === p.phone).map((c) => c.id) : [],
        byEmail: p.email ? contacts.filter((c) => c.email?.toLowerCase() === p.email!.toLowerCase()).map((c) => c.id) : [] };
    },
    async createContact(b) {
      calls.push({ op: "create", arg: b });
      o.beforeCreate?.(contacts);
      const f = failNow("create");
      if (f && !o.fail!.afterSave) throw err();
      if (contacts.some((c) => (b.email && c.email === b.email) || (b.phone && c.phone === b.phone))) throw new Error("HighLevel 400: This location does not allow duplicated contacts.");
      const c: Contact = { id: `c${++n}`, ...b, tags: [] }; contacts.push(c);
      if (f) throw err(); // saved, answer lost
      return { contactId: c.id };
    },
    async addTags(id, tags) {
      calls.push({ op: "tags", arg: { id, tags } }); const f = failNow("tags"); if (f && !o.fail!.afterSave) throw err();
      const c = contacts.find((x) => x.id === id)!; c.tags = [...new Set([...c.tags, ...tags])]; if (f) throw err();
    },
    async addNote(id, body) {
      calls.push({ op: "note", arg: { id } }); const f = failNow("note"); if (f && !o.fail!.afterSave) throw err();
      notes.push(`${id}:${body.slice(0, 10)}`); if (f) throw err();
    },
  };
  const count = (op: string) => calls.filter((c) => c.op === op).length;
  const writes = () => calls.filter((c) => c.op !== "find").length;
  return { ghl, calls, contacts, notes, count, writes };
}
function fakeAds(rows: unknown[] = LEADS) {
  const queries: string[] = [];
  return { queries, ads: async (q: string) => {
    queries.push(q);
    if (q.includes("FROM local_services_lead_conversation")) return CONVOS;
    if (q.includes("local_services_lead.id IN")) { const ids = q.match(/IN \(([^)]*)\)/)![1].split(", "); return LEADS.filter((r) => ids.includes(parseLeadRow(r)!.id)); }
    return rows;
  } };
}
const crmNone: CrmLookup = async () => 0;
const opts = (o: Partial<RunOptions> = {}): RunOptions => ({ now: NOW, timeZone: TZ, config: CFG, sleep: noSleep, days: 2, ...o });
const W = { writeMode: "create_new" as const };
/** A row as an older build, a write-enabled build or a person's hand edit could have left it. */
function seed(store: ReturnType<typeof fakeStore>, id: string, p: Partial<Row>) {
  store.rows.set(id, { status: "failed", claimedBy: null, ghlContactId: null, owned: false, tagsAdded: false, noteAdded: false, inflight: null, attempts: 1, updatedAt: store.clock.now - 1000, ...p });
}

// ── Pure helpers ────────────────────────────────────────────────────────────────────────────────────────────
test("parses REST rows, phone, names, the script's exact tags", () => {
  assert.equal(lead("9001").type, "PHONE_CALL");
  assert.equal(lead("9004").creditState, "CREDITED");
  assert.equal(parseLeadRow({}), null);
  assert.equal(normalizePhone("(480) 555-0101"), "+14805550101");
  assert.deepEqual(splitName("JANE q. tester"), { first: "Jane", last: "Q. Tester" });
  assert.equal(typeTag("PHONE_CALL"), "lsa phone call");
  assert.deepEqual(tagsFor(lead("9004"), CFG), ["lsa lead", "google lsa", "ryze", "lsa booking"]);
});

test("skips wiped out, disabled and no-contact leads", () => {
  assert.equal(skipReason(lead("9003")), "status");
  assert.equal(skipReason(lead("9006")), "status");
  assert.equal(skipReason(lead("9005")), "no_contact");
  assert.equal(skipReason(lead("9002")), null);
});

test("create body: no tags, no placeholder name", () => {
  assert.deepEqual(buildContact(lead("9001"), CFG), { locationId: "loc_test", firstName: "Jane", lastName: "Q. Tester", source: "Google LSA", phone: "+14805550101" });
  const b = buildContact(lead("9002"), CFG);
  assert.ok(!("tags" in b) && !("firstName" in b) && !("lastName" in b));
});

test("note never states a dollar amount", () => {
  const c = parseConversationRows(CONVOS);
  const n = buildNote(lead("9004"), c.get(lead("9004").resourceName)!);
  assert.match(n, /Google credit: Credited back/);
  assert.doesNotMatch(n, /\$/);
});

test("queries: account time, safe IN lists, re-read by numeric id only", () => {
  assert.equal(gaqlDateTime(NOW, TZ), "2026-12-16 22:00:00");
  assert.match(leadsQuery(NOW, TZ), /creation_date_time >= '2026-12-16 22:00:00'/);
  assert.equal(conversationsQuery(["x' OR 1=1 --"]), null);
  assert.equal(leadsByIdQuery(["1 OR 1=1", "abc"]), null);
  const q = leadsByIdQuery(["9001", "9001", "x", "9004"])!;
  assert.match(q, /^SELECT[\s\S]*FROM local_services_lead\nWHERE local_services_lead\.id IN \(9001, 9004\)$/);
});

test("since: backfill, last run − 1 h, first run doesn't backfill; account time parsing", () => {
  assert.equal(sinceFor(NOW, null, 7).toISOString(), "2026-12-10T05:00:00.000Z");
  assert.equal(sinceFor(NOW, new Date("2026-12-17T04:45:00Z")).toISOString(), "2026-12-17T03:45:00.000Z");
  assert.equal(sinceFor(NOW, null).toISOString(), "2026-12-17T04:00:00.000Z");
  assert.equal(parseAccountTime("2026-12-16 21:50:00", TZ)!.toISOString(), "2026-12-17T04:50:00.000Z");
  assert.equal(parseAccountTime("2026-07-01 12:00:00", "America/New_York")!.toISOString(), "2026-07-01T16:00:00.000Z");
  assert.equal(parseAccountTime("yesterday", TZ), null);
});

test("write outcome: only explicit rejections count as 'nothing saved'", () => {
  for (const e of ["HighLevel 400: dup", "HighLevel 401: bad token", "HighLevel 422: invalid", "HighLevel 429: Too many requests"]) assert.equal(writeOutcome(new Error(e)), "not_saved");
  for (const e of ["HighLevel 500: oops", "HighLevel 502: gateway", "fetch failed", "The operation was aborted due to timeout", "HighLevel 408: timeout"]) assert.equal(writeOutcome(new Error(e)), "uncertain");
});

test("rate limit: waits and retries only 429", async () => {
  const waits: number[] = []; let n = 0;
  assert.equal(await withRateLimitRetry(async () => { if (n++ < 2) throw new Error("HighLevel 429: Too many requests"); return "ok"; }, async (ms) => { waits.push(ms); }), "ok");
  assert.deepEqual(waits, [2000, 5000]);
  await assert.rejects(withRateLimitRetry(async () => { throw new Error("HighLevel 500: x"); }, async () => {}), /500/);
});

test("server.ts keeps GoHighLevel writes off in code", () => {
  const src = readFileSync(join(__dirname, "..", "server.ts"), "utf8");
  assert.match(src, /const WRITE_MODE: WriteMode = "off";/);
  assert.doesNotMatch(src, /WRITE_MODE\s*=\s*"create_new"|writeMode:\s*"create_new"/);
  const hl = readFileSync(join(__dirname, "..", "..", "highlevel.ts"), "utf8");
  assert.doesNotMatch(hl, /ghlUpsertContact|\/opportunities/);
});

// ── Review mode (the only mode the app uses) ────────────────────────────────────────────────────────────────
test("review mode: only lookups in GoHighLevel, never a write", async () => {
  const store = fakeStore(); const g = fakeGhl({ existing: [{ id: "old1", phone: "+14805550104", tags: ["meta"] }] }); const a = fakeAds();
  const r = await runSync({ ads: a.ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(g.writes(), 0);
  assert.deepEqual({ inGhl: r.inGhl, missing: r.missing, skipped: r.skipped, deferred: r.deferred }, { inGhl: 1, missing: 2, skipped: 3, deferred: 1 });
  assert.equal(store.rows.get("9004")!.status, "in_ghl");
  assert.equal(store.rows.get("9004")!.ghlContactId, "old1");
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  assert.ok(!a.queries.some((q) => q.includes("conversation"))); // not needed when nothing is written
  assert.deepEqual(g.contacts[0].tags, ["meta"]);
});

test("ambiguous: phone and email on two different contacts → needs review", async () => {
  const store = fakeStore();
  const g = fakeGhl({ existing: [{ id: "p1", phone: "+14805550104", tags: [] }, { id: "e1", email: "sam@example.com", tags: [] }] });
  const r = await runSync({ ads: fakeAds().ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("9004")!.status, "needs_review");
  assert.match(store.rows.get("9004")!.reason!, /two different GoHighLevel contacts/);
  assert.ok(r.review >= 1);
});

test("ambiguous: not in GoHighLevel but already a RyzeOS customer → needs review", async () => {
  const store = fakeStore(); const g = fakeGhl();
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: async (p) => (p.phone === "+14805550101" ? 1 : 0), store }, opts(W));
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.match(store.rows.get("9001")!.reason!, /RyzeOS customer/);
  assert.equal(g.writes(), 0); // even with writes on
});

test("settle time: a 10-minute-old lead waits, start time stops at the settle cutoff", async () => {
  const store = fakeStore();
  await runSync({ ads: fakeAds().ads, ghl: fakeGhl().ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.has("9007"), false);
  assert.equal(store.last()!.toISOString(), "2026-12-17T04:45:00.000Z");
});

test("concurrency: another run's lock → nothing; another run's lead → not touched", async () => {
  const s1 = fakeStore(undefined, { lockHeld: true }); const g1 = fakeGhl();
  assert.equal((await runSync({ ads: fakeAds().ads, ghl: g1.ghl, crm: crmNone, store: s1 }, opts())).locked, true);
  assert.equal(g1.calls.length, 0);
  const s2 = fakeStore(); await s2.claim(lead("9001"), "other-run"); const g2 = fakeGhl();
  await runSync({ ads: fakeAds().ads, ghl: g2.ghl, crm: crmNone, store: s2 }, opts());
  assert.ok(!g2.calls.some((c) => (c.arg as { phone?: string }).phone === "+14805550101"));
});

test("STRANDED LEAD (was a real bug): run dies holding it, start time moves on → swept and re-read by id", async () => {
  const clock = { now: NOW.getTime() }; const store = fakeStore(clock); const g = fakeGhl();
  store.crashMarkFailed = true;
  await assert.rejects(runSync({ ads: fakeAds(ONE).ads, ghl: { ...g.ghl, findContacts: async () => { throw new Error("CRASH (process killed)"); } }, crm: crmNone, store }, opts()));
  store.crashMarkFailed = false;
  assert.equal(store.rows.get("9001")!.status, "pending");
  // Later runs: Google's time window no longer includes the lead (start time moved on).
  clock.now += 30 * 60_000;
  await runSync({ ads: fakeAds([]).ads, ghl: g.ghl, crm: crmNone, store }, opts({ now: new Date(clock.now), days: null }));
  assert.equal(store.rows.get("9001")!.status, "pending"); // not stale yet: left alone
  clock.now += STALE_PENDING_MS;
  const r = await runSync({ ads: fakeAds([]).ads, ghl: g.ghl, crm: crmNone, store }, opts({ now: new Date(clock.now), days: null }));
  assert.equal(r.reread, 1);
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl"); // handled, not lost
});

test("lookup errors (reads) are safe to retry: failed now, retried next run", async () => {
  const store = fakeStore(); const g = fakeGhl({ fail: { op: "find", times: 1, error: "The operation was aborted due to timeout" } });
  const r1 = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(r1.failed, 1);
  assert.equal(store.last(), null);
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
});

test("gives up after MAX_ATTEMPTS", async () => {
  const store = fakeStore(); const g = fakeGhl({ fail: { op: "find", error: "HighLevel 401: Invalid token" } });
  let r;
  for (let i = 0; i < MAX_ATTEMPTS; i++) r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(r!.gaveUp, 1);
  assert.equal(store.rows.get("9001")!.status, "gave_up");
});

test("a lead time that can't be read is flagged, not dropped", async () => {
  const bad = { localServicesLead: { resourceName: "customers/1/localServicesLeads/77", id: "77", leadType: "MESSAGE", leadStatus: "NEW", creationDateTime: "", contactDetails: { phoneNumber: "4805550177" } } };
  const store = fakeStore(); const g = fakeGhl();
  await runSync({ ads: fakeAds([bad]).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("77")!.status, "needs_review");
  assert.equal(g.calls.length, 0);
});

test("dry run: no GoHighLevel calls, no writes, no lock; only SELECTs to Google", async () => {
  const store = fakeStore(); const g = fakeGhl(); const a = fakeAds();
  const r = await runSync({ ads: a.ads, ghl: g.ghl, crm: crmNone, store }, opts({ dryRun: true }));
  assert.equal(r.previews.length, 3);
  assert.equal(g.calls.length, 0);
  assert.equal(store.rows.size, 0);
  assert.equal(store.lock(), null);
  for (const q of a.queries) assert.match(q, /^SELECT\b/);
});

// ── The write path (kept for review; never used by the app): uncertain writes go to review, never repeated ──
test("write path happy case: create (no upsert), then tags, then note, one of each", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(r.synced, 1);
  assert.deepEqual([g.count("create"), g.count("tags"), g.count("note")], [1, 1, 1]);
  const row = store.rows.get("9001")!;
  assert.deepEqual([row.owned, row.tagsAdded, row.noteAdded, row.inflight], [true, true, true, null]);
});

for (const op of ["create", "tags", "note"] as const) {
  test(`lost response after ${op} (saved, answer lost) → needs review, never repeated`, async () => {
    const store = fakeStore(); const g = fakeGhl({ fail: { op, times: 1, afterSave: true } });
    const r1 = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
    assert.equal(r1.review, 1);
    assert.equal(store.rows.get("9001")!.status, "needs_review");
    assert.match(store.rows.get("9001")!.reason!, new RegExp(`${op} may or may not have been saved`));
    const before = g.writes();
    await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
    assert.equal(g.writes(), before); // nothing repeated
    assert.equal(g.contacts.length, 1);
    assert.equal(g.count(op), 1);
  });
}

test("5xx on create → uncertain → review, not retried", async () => {
  const store = fakeStore(); const g = fakeGhl({ fail: { op: "create", times: 1, error: "HighLevel 502: Bad gateway" } });
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(g.count("create"), 1);
  assert.equal(store.rows.get("9001")!.status, "needs_review");
});

test("crash after GoHighLevel saved, before RyzeOS recorded it → in-flight mark → swept to review, nothing repeated", async () => {
  const clock = { now: NOW.getTime() }; const store = fakeStore(clock); const g = fakeGhl();
  store.crashSaveAfterWrite = 1; store.crashMarkFailed = true;
  await assert.rejects(runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W)));
  store.crashMarkFailed = false;
  assert.equal(store.rows.get("9001")!.inflight, "create");
  clock.now += STALE_PENDING_MS + 60_000;
  const r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts({ ...W, now: new Date(clock.now) }));
  assert.equal(r.swept, 1);
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.equal(g.count("create"), 1);
  assert.equal(g.count("tags"), 0);
});

test("crash after marking a write in flight but before sending it → still review (can't tell)", async () => {
  const clock = { now: NOW.getTime() }; const store = fakeStore(clock); const g = fakeGhl();
  await store.claim(lead("9001"), "dead-run");
  await store.saveProgress(lead("9001"), "dead-run", { inflight: "create" });
  clock.now += STALE_PENDING_MS + 60_000;
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts({ ...W, now: new Date(clock.now) }));
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.equal(g.writes(), 0);
});

test("another intake creates the person between our lookup and create → 400, nothing overwritten; next run: in_ghl", async () => {
  const store = fakeStore();
  let once = true;
  const g = fakeGhl({ beforeCreate: (cs) => { if (once) { once = false; cs.push({ id: "native", phone: "+14805550101", firstName: "Jane", tags: ["native lsa"] }); } } });
  const r1 = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(r1.failed, 1); // 400 = nothing saved, safe to look again
  assert.equal(store.rows.get("9001")!.inflight, null);
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(store.rows.get("9001")!.status, "in_ghl");
  assert.deepEqual(g.contacts, [{ id: "native", phone: "+14805550101", firstName: "Jane", tags: ["native lsa"] }]);
  assert.equal(g.count("tags") + g.count("note"), 0);
});

test("429 on create: GoHighLevel saved nothing, so it waits and tries again once more", async () => {
  const store = fakeStore(); const g = fakeGhl({ fail: { op: "create", times: 1, error: "HighLevel 429: Too many requests" } });
  const r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(r.synced, 1);
  assert.equal(g.contacts.length, 1);
});


// ── 2026-12-18: review mode can't write, whatever the database holds (F1) ─────────────────────────────────────
const LEGACY: [string, Partial<Row>][] = [
  ["owned contact, tags + note not done (F1)", { ghlContactId: "c77", owned: true }],
  ["owned contact, tags done, note not done", { ghlContactId: "c77", owned: true, tagsAdded: true }],
  ["contact id only (not owned)", { ghlContactId: "c77" }],
  ["owned flag without a contact id", { owned: true }],
  ["tags marked added, no contact", { tagsAdded: true }],
  ["note write in flight", { ghlContactId: "c77", owned: true, tagsAdded: true, inflight: "note" }],
];
for (const [name, p] of LEGACY) {
  for (const mode of ["off", "create_new"] as const) {
    test(`legacy/failed row with ${name} → needs review, no GoHighLevel call (${mode})`, async () => {
      const store = fakeStore(); seed(store, "9001", p);
      const g = fakeGhl({ existing: [{ id: "c77", phone: "+14805550101", tags: [] }] });
      const r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts({ writeMode: mode }));
      assert.equal(g.calls.length, 0); // not even a lookup: stored progress goes straight to a person
      assert.equal(store.rows.get("9001")!.status, "needs_review");
      assert.match(store.rows.get("9001")!.reason!, /earlier attempt recorded GoHighLevel progress/);
      assert.equal(r.synced, 0);
    });
  }
}

test("a person setting a review row back to failed can't cause a write (the F1 path)", async () => {
  const store = fakeStore(); seed(store, "9001", { status: "needs_review", ghlContactId: "c77", owned: true });
  store.rows.get("9001")!.status = "failed"; // hand edit / "check again"
  const g = fakeGhl();
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(g.writes(), 0);
  assert.equal(store.rows.get("9001")!.status, "needs_review");
});

test("lookupOnly: create, tags and note throw before reaching GoHighLevel; lookups pass through", async () => {
  const g = fakeGhl({ existing: [{ id: "x1", phone: "+14805550101", tags: [] }] });
  const lo = lookupOnly(g.ghl);
  await assert.rejects(lo.createContact({} as never), new RegExp(BLOCKED));
  await assert.rejects(lo.addTags("x1", ["a"]), new RegExp(BLOCKED));
  await assert.rejects(lo.addNote("x1", "n"), new RegExp(BLOCKED));
  assert.equal(g.calls.length, 0);
  assert.deepEqual(await lo.findContacts({ phone: "+14805550101", email: null }), { byPhone: ["x1"], byEmail: [] });
});

test("any write mode other than exactly create_new is review mode", async () => {
  for (const m of ["CREATE_NEW", "on", "true", undefined, ""] as unknown as RunOptions["writeMode"][]) {
    const store = fakeStore(); const g = fakeGhl();
    const r = await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts({ writeMode: m }));
    assert.equal(r.writeMode, "off"); assert.equal(g.writes(), 0); assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  }
});

test("server.ts: no GoHighLevel write helper imported; the real client is lookupOnly", () => {
  const src = readFileSync(join(__dirname, "..", "server.ts"), "utf8");
  assert.doesNotMatch(src, /ghlCreateContact|ghlAddTags|ghlAddNote/);
  assert.match(src, /const ghlApi: GhlApi = lookupOnly\(/);
  assert.match(src, /import \{ LSA_TOKEN_ENV, ghlLookupContacts, lsaGhlKeysSet, lsaGhlReady, lsaGhlToken \} from "\.\.\/highlevel";/);
});

test("Check now: Owner only, real run is lookups only with a short budget; no schedule added anywhere", () => {
  const actions = readFileSync(join(__dirname, "..", "..", "..", "app", "(app)", "settings", "integrations", "actions.ts"), "utf8");
  const fn = actions.slice(actions.indexOf("export async function lsaGhlCheckNowAction"));
  const body = fn.slice(0, fn.indexOf("\n}\n"));
  assert.match(body, /await requireOwner\(\)/);
  assert.match(body, /runLsaGhlSync\(\{ dryRun: false,/);
  assert.match(body, /budgetMs: CHECK_NOW_BUDGET_MS/);
  const server = readFileSync(join(__dirname, "..", "server.ts"), "utf8");
  assert.match(server, /if \(!opt\.dryRun && !st\.live\) return \{ error:/);
  assert.match(server, /export const WRITE_MODE: WriteMode = "off"|const WRITE_MODE[^=]*= "off"/);
  const fns = join(__dirname, "..", "..", "..", "..", "netlify", "functions");
  for (const f of readdirSync(fns)) assert.doesNotMatch(readFileSync(join(fns, f), "utf8"), /lsa-ghl|runLsaGhlSync/, f);
});

// ── Still-live run after stale recovery, lost claims, lost lock ──────────────────────────────────────────────
test("still-live run A after its lead was swept and taken by run B: A changes nothing, counts it lost, stops", async () => {
  const clock = { now: NOW.getTime() }; const store = fakeStore(clock);
  const g = fakeGhl({ existing: [{ id: "x1", phone: "+14805550101", tags: [] }] });
  let paused = true;
  const slow: GhlApi = { ...g.ghl, async findContacts(p) {
    if (paused && p.phone === "+14805550101") {
      paused = false;
      // While A waits on GoHighLevel for over an hour, run B starts: sweeps A's lead, claims it, takes the lock.
      clock.now += STALE_PENDING_MS + 60_000;
      await store.sweep(STALE_PENDING_MS);
      assert.ok(await store.claim(lead("9001"), "B"));
      store.stealLock("B");
    }
    return g.ghl.findContacts(p);
  } };
  const r = await runSync({ ads: fakeAds([LEADS[0], LEADS[3]]).ads, ghl: slow, crm: crmNone, store }, opts({ runId: "A" }));
  assert.equal(r.lost, 1);
  assert.equal(r.lockLost, true);
  assert.equal(store.rows.get("9001")!.status, "pending"); assert.equal(store.rows.get("9001")!.claimedBy, "B");
  assert.equal(store.rows.get("9001")!.ghlContactId, null);
  assert.equal(store.rows.has("9004"), false); // A stopped before its next lead
  assert.equal(store.last(), null); // start time not moved
  assert.equal(store.lock(), "B"); // A's release didn't drop B's lock
});

test("still-live run A mid-create when swept (write mode, tests only): row goes to review, A records nothing, no tags/note", async () => {
  const clock = { now: NOW.getTime() }; const store = fakeStore(clock); const g = fakeGhl();
  const slow: GhlApi = { ...g.ghl, async createContact(b) {
    clock.now += STALE_PENDING_MS + 60_000; await store.sweep(STALE_PENDING_MS); store.stealLock("B");
    return g.ghl.createContact(b);
  } };
  const r = await runSync({ ads: fakeAds(ONE).ads, ghl: slow, crm: crmNone, store }, opts({ ...W, runId: "A" }));
  assert.equal(r.lost, 1);
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.equal(store.rows.get("9001")!.ghlContactId, null); // the contact A made is NOT recorded as ours
  assert.deepEqual([g.count("create"), g.count("tags"), g.count("note")], [1, 0, 0]);
  // B (and later runs) never retry it.
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts({ ...W, now: new Date(clock.now), runId: "C" }));
  assert.equal(g.count("create"), 1);
});

// ── Partial or malformed responses ───────────────────────────────────────────────────────────────────────────
for (const [name, ans] of [["a number id", { byPhone: [123], byEmail: [] }], ["an empty object", {}], ["null", null], ["an empty-string id", { byPhone: ["  "], byEmail: [] }], ["an array", []],
  ["null instead of a list", { byPhone: null, byEmail: [] }], ["a single id instead of a list", { byPhone: "x1", byEmail: [] }]] as const) {
  test(`GoHighLevel lookup answers ${name} → needs review, never read as "not in GoHighLevel"`, async () => {
    const store = fakeStore(); const g = fakeGhl();
    await runSync({ ads: fakeAds(ONE).ads, ghl: { ...g.ghl, findContacts: async () => ans as never }, crm: crmNone, store }, opts(W));
    assert.equal(store.rows.get("9001")!.status, "needs_review");
    assert.match(store.rows.get("9001")!.reason!, /couldn't be read/);
    assert.equal(g.writes(), 0);
  });
}

test("create answers without a contact id (write mode, tests only) → review, no tags/note, never retried", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const odd: GhlApi = { ...g.ghl, createContact: async () => ({}) as never };
  await runSync({ ads: fakeAds(ONE).ads, ghl: odd, crm: crmNone, store }, opts(W));
  await runSync({ ads: fakeAds(ONE).ads, ghl: odd, crm: crmNone, store }, opts(W));
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.equal(g.count("tags") + g.count("note"), 0);
});

test("Google rows that can't be read: counted, the rest handled, start time not moved", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const rows = [LEADS[0], { localServicesLead: { leadType: "PHONE_CALL" } }, "garbage", null];
  const r = await runSync({ ads: fakeAds(rows).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(r.malformed, 3);
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  assert.equal(store.last(), null);
  assert.ok(r.errors.some((e) => /couldn't be read/.test(e.error)));
});

test("Google answers something that isn't a list: nothing handled, start time not moved", async () => {
  const store = fakeStore(); const g = fakeGhl();
  const r = await runSync({ ads: async () => ({ error: "partial" }) as never, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(r.malformed, 1); assert.equal(g.calls.length, 0); assert.equal(store.last(), null);
});

test("re-read by id: ids Google no longer returns → review (no endless retry); a garbled answer marks nothing", async () => {
  const store = fakeStore(); seed(store, "9999", {}); seed(store, "9001", {});
  const r = await runSync({ ads: fakeAds([]).ads, ghl: fakeGhl().ghl, crm: crmNone, store }, opts({ days: null }));
  assert.equal(store.rows.get("9999")!.status, "needs_review");
  assert.match(store.rows.get("9999")!.reason!, /didn't return this lead/);
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  assert.equal(r.reread, 1);
  const s2 = fakeStore(); seed(s2, "9999", {});
  const garbled = async (q: string) => (q.includes("IN (") ? ["junk"] : []);
  await runSync({ ads: garbled, ghl: fakeGhl().ghl, crm: crmNone, store: s2 }, opts({ days: null }));
  assert.equal(s2.rows.get("9999")!.status, "failed"); // kept for the next run, not marked from a bad answer
});

// ── Wiped-out failed leads, retry order ──────────────────────────────────────────────────────────────────────
test("a failed lead Google now says to skip (wiped out) → skipped, no longer re-read; with progress → review", async () => {
  const store = fakeStore(); seed(store, "9003", {}); seed(store, "9006", { ghlContactId: "c1", owned: true });
  await runSync({ ads: fakeAds([LEADS[2], LEADS[5]]).ads, ghl: fakeGhl().ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("9003")!.status, "skipped");
  assert.equal(store.rows.get("9006")!.status, "needs_review");
});

test("retry starvation: with room for one lead, the oldest (a retried lead) goes before newer ones", async () => {
  const store = fakeStore(); seed(store, "9001", {}); // failed earlier, now outside the window
  const r = await runSync({ ads: fakeAds([LEADS[1], LEADS[3]]).ads, ghl: fakeGhl().ghl, crm: crmNone, store }, opts({ maxLeads: 1 }));
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  assert.equal(store.rows.has("9002"), false); assert.equal(store.rows.has("9004"), false); assert.equal(r.deferred, 2);
  assert.equal(store.last(), null); // capped: start time stays so 9002/9004 come next run
});

test("person's 'check again' on a missing lead: looked up again read-only; found now → in GoHighLevel", async () => {
  const store = fakeStore(); const g = fakeGhl();
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("9001")!.status, "missing_in_ghl");
  g.contacts.push({ id: "added-by-office", phone: "+14805550101", tags: [] });
  store.rows.get("9001")!.status = "failed"; // what lsaGhlRecheck does
  await runSync({ ads: fakeAds([]).ads, ghl: g.ghl, crm: crmNone, store }, opts({ days: null }));
  assert.equal(store.rows.get("9001")!.status, "in_ghl");
  assert.match(store.rows.get("9001")!.reason!, /exactly one GoHighLevel contact/);
  assert.equal(g.writes(), 0);
});

test("duplicates already in GoHighLevel: two contacts share the phone → needs review (full lookup), even in write mode", async () => {
  const store = fakeStore();
  const g = fakeGhl({ existing: [{ id: "d1", phone: "+14805550101", tags: [] }, { id: "d2", phone: "+14805550101", tags: [] }] });
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store }, opts(W));
  assert.equal(store.rows.get("9001")!.status, "needs_review");
  assert.match(store.rows.get("9001")!.reason!, /2 GoHighLevel contacts share this phone \(possible duplicates\)/);
  assert.equal(g.writes(), 0);
});

test("duplicates by email (any case) → needs review; one contact by phone and the same one by email → in_ghl", async () => {
  const s1 = fakeStore();
  const g1 = fakeGhl({ existing: [{ id: "e1", email: "SAM@example.com", tags: [] }, { id: "e2", email: "sam@example.com", tags: [] }] });
  await runSync({ ads: fakeAds([LEADS[3]]).ads, ghl: g1.ghl, crm: crmNone, store: s1 }, opts());
  assert.equal(s1.rows.get("9004")!.status, "needs_review"); assert.match(s1.rows.get("9004")!.reason!, /share this email/);
  const s2 = fakeStore();
  const g2 = fakeGhl({ existing: [{ id: "one", phone: "+14805550104", email: "sam@example.com", tags: [] }] });
  await runSync({ ads: fakeAds([LEADS[3]]).ads, ghl: g2.ghl, crm: crmNone, store: s2 }, opts());
  assert.equal(s2.rows.get("9004")!.status, "in_ghl"); assert.equal(s2.rows.get("9004")!.ghlContactId, "one");
});

test("more matches than could be read (truncated) → needs review, never in_ghl or missing", async () => {
  const store = fakeStore(); const g = fakeGhl();
  await runSync({ ads: fakeAds(ONE).ads, ghl: { ...g.ghl, findContacts: async () => ({ byPhone: ["a"], byEmail: [], truncated: true }) }, crm: crmNone, store }, opts());
  assert.equal(store.rows.get("9001")!.status, "needs_review"); assert.match(store.rows.get("9001")!.reason!, /than could be read/);
});

test("Settings review actions send the row version and use the account-scoped, versioned server call", () => {
  const actions = readFileSync(join(__dirname, "..", "..", "..", "app", "(app)", "settings", "integrations", "actions.ts"), "utf8");
  const fn = actions.slice(actions.indexOf("export async function lsaGhlReviewAction"), actions.indexOf("export async function lsaGhlPreviewAction"));
  assert.match(fn, /requireOwner\(\)/);
  assert.match(fn, /seenVersion: String\(f\.get\("version"\)/);
  assert.doesNotMatch(fn, /accountId/); // the account comes from the server's connected account, never from the form
  const page = readFileSync(join(__dirname, "..", "..", "..", "app", "(app)", "settings", "integrations", "page.tsx"), "utf8");
  assert.match(page, /name="version" value=\{r\.version\}/);
  const server = readFileSync(join(__dirname, "..", "server.ts"), "utf8");
  assert.match(server, /updatedAt: seen, status: \{ in: allowed \}/);
  assert.match(server, /lsaGhlReviewEvent\.create/);
});

test("coverage: a complete run reports exactly the window it read; an incomplete one reports nothing", async () => {
  const store = fakeStore();
  await runSync({ ads: fakeAds(ONE).ads, ghl: fakeGhl().ghl, crm: crmNone, store }, opts({ days: null }));
  assert.equal(store.since()!.toISOString(), "2026-12-17T04:00:00.000Z"); // first run: now − 1 h, nothing older
  assert.equal(store.last()!.toISOString(), "2026-12-17T04:45:00.000Z");
  const s2 = fakeStore(); const g = fakeGhl({ fail: { op: "find", times: 1, error: "fetch failed" } });
  await runSync({ ads: fakeAds(ONE).ads, ghl: g.ghl, crm: crmNone, store: s2 }, opts({ days: null }));
  assert.equal(s2.last(), null); assert.equal(s2.since(), null);
});

test("server.ts: per-account state keys, no global cursor read, account checked under a lock, errors caught", () => {
  const src = readFileSync(join(__dirname, "..", "server.ts"), "utf8");
  assert.doesNotMatch(src, /"lsaghl\.cursor"|"lsaghl\.lastRun"/);
  assert.match(src, /lsaghl\.coverage\.\$\{acc\}/);
  assert.match(src, /FROM "Setting" WHERE key = 'googleads\.config' FOR SHARE/);
  assert.match(src, /accountId_lsaLeadId/);
  assert.match(src, /catch \(e\) \{\s*console\.error\("lsaGhlReview failed \(rolled back\)"/);
  const actions = readFileSync(join(__dirname, "..", "..", "..", "app", "(app)", "settings", "integrations", "actions.ts"), "utf8");
  assert.match(actions, /pageAccount: String\(f\.get\("account"\)/);
  const page = readFileSync(join(__dirname, "..", "..", "..", "app", "(app)", "settings", "integrations", "page.tsx"), "utf8");
  assert.match(page, /name="account" value=\{r\.account\}/);
});
