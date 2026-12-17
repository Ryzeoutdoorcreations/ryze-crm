/** LSA → GoHighLevel sync tests. Fixtures only: no Google, no GoHighLevel, no database. Run: npm run test:lsa */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildContact, buildNote, conversationsQuery, DEFAULT_SOURCE, DEFAULT_TAGS, gaqlDateTime, leadsQuery, normalizePhone, parseConversationRows, parseLeadRow, sinceFor, skipReason, splitName, typeTag, type SyncConfig } from "../core";
import { runSync, type GhlApi, type LeadStore } from "../run";

const fx = (f: string) => (JSON.parse(readFileSync(join(__dirname, "fixtures", f), "utf8")) as { results: unknown[] }).results;
const LEADS = fx("leads.json");
const CONVOS = fx("conversations.json");
const CFG: SyncConfig = { locationId: "loc_test", tags: DEFAULT_TAGS, source: DEFAULT_SOURCE };
const TZ = "America/Phoenix";
const lead = (id: string) => LEADS.map(parseLeadRow).find((l) => l?.id === id)!;

// ── Fakes ──
function fakeStore(init: Record<string, string> = {}, lastRun: Date | null = null) {
  const rows = new Map<string, { status: string; ghlContactId?: string; error?: string }>(Object.entries(init).map(([k, v]) => [k, { status: v }]));
  let last = lastRun;
  const store: LeadStore & { rows: typeof rows; last: () => Date | null } = {
    rows, last: () => last,
    async handled(ids) { return new Set(ids.filter((id) => ["synced", "skipped"].includes(rows.get(id)?.status ?? ""))); },
    async claim(l) { const r = rows.get(l.id); if (r && r.status !== "failed") return false; rows.set(l.id, { status: "pending" }); return true; },
    async markSynced(l, r) { rows.set(l.id, { status: "synced", ghlContactId: r.ghlContactId }); },
    async markSkipped(l, reason) { rows.set(l.id, { status: "skipped", error: reason }); },
    async markFailed(l, error) { rows.set(l.id, { status: "failed", error }); },
    async lastRun() { return last; },
    async setLastRun(at) { last = at; },
  };
  return store;
}
function fakeGhl(opts: { failFor?: string; existingPhone?: string } = {}) {
  const calls: { op: string; body: unknown }[] = [];
  let n = 0;
  const ghl: GhlApi = {
    async upsertContact(body) {
      calls.push({ op: "upsert", body });
      if (opts.failFor && body.phone === opts.failFor) throw new Error("HighLevel: HTTP 500");
      return { contactId: `c${++n}`, isNew: body.phone !== opts.existingPhone };
    },
    async addNote(contactId, body) { calls.push({ op: "note", body: { contactId, body } }); },
    async createOpportunity(body) { calls.push({ op: "opportunity", body }); },
  };
  return { ghl, calls };
}
function fakeAds(fail?: "conversations") {
  const queries: string[] = [];
  return { queries, ads: async (q: string) => {
    queries.push(q);
    if (q.includes("FROM local_services_lead_conversation")) { if (fail) throw new Error("PERMISSION_DENIED"); return CONVOS; }
    return LEADS;
  } };
}
const NOW = new Date("2026-12-17T05:00:00Z");

// ── Pure helpers ──
test("parses REST rows (camelCase, int64 as strings)", () => {
  const l = lead("9001");
  assert.equal(l.type, "PHONE_CALL");
  assert.equal(l.charged, true);
  assert.equal(l.phone, "(480) 555-0101");
  assert.equal(lead("9004").creditState, "CREDITED");
  assert.equal(parseLeadRow({}), null);
});

test("phone, names and tags match the Python script", () => {
  assert.equal(normalizePhone("(480) 555-0101"), "+14805550101");
  assert.equal(normalizePhone("+14805550104"), "+14805550104");
  assert.equal(normalizePhone(""), null);
  assert.deepEqual(splitName("JANE q. tester"), { first: "Jane", last: "Q. Tester" });
  assert.deepEqual(splitName("Sam O'Brien-Lee"), { first: "Sam", last: "O'Brien-Lee" });
  assert.equal(typeTag("PHONE_CALL"), "lsa phone call");
  assert.equal(typeTag("BOOKING"), "lsa booking");
  // GoHighLevel workflows trigger on these exact tags: changing them needs David's OK.
  assert.deepEqual([...DEFAULT_TAGS], ["lsa lead", "google lsa", "ryze"]);
  assert.equal(DEFAULT_SOURCE, "Google LSA");
});

test("skips wiped out, disabled and no-contact leads", () => {
  assert.equal(skipReason(lead("9003")), "status");
  assert.equal(skipReason(lead("9006")), "status");
  assert.equal(skipReason(lead("9005")), "no_contact");
  assert.equal(skipReason(lead("9002")), null); // email only is fine
});

test("contact payload", () => {
  assert.deepEqual(buildContact(lead("9001"), CFG), { locationId: "loc_test", firstName: "Jane", lastName: "Q. Tester", source: "Google LSA", tags: ["lsa lead", "google lsa", "ryze", "lsa phone call"], phone: "+14805550101" });
  const noName = buildContact(lead("9002"), CFG);
  assert.equal(noName.firstName, "LSA");
  assert.equal(noName.lastName, "Lead");
  assert.equal(noName.email, "sample.lead@example.com");
  assert.equal("phone" in noName, false);
});

test("note: calls, messages, charged + credit, never a dollar amount", () => {
  const c = parseConversationRows(CONVOS);
  const n1 = buildNote(lead("9001"), c.get(lead("9001").resourceName)!);
  assert.match(n1, /Type: Phone Call/);
  assert.match(n1, /Charged by Google: Yes/);
  assert.match(n1, /📞 Call 2026-12-16 09:15:00 \(125s\)/);
  assert.match(n1, /Recording: https:\/\/example.com\/recording\/9001/);
  const n2 = buildNote(lead("9002"), c.get(lead("9002").resourceName)!);
  assert.ok(n2.indexOf("💬 Customer") < n2.indexOf("💬 Business"));
  const n4 = buildNote(lead("9004"), c.get(lead("9004").resourceName)!);
  assert.match(n4, /Google credit: Credited back/);
  assert.match(n4, /\(missed\/unknown\)/);
  for (const n of [n1, n2, n4]) assert.doesNotMatch(n, /\$/);
});

test("queries: account-time since, safe IN list", () => {
  // 05:00 UTC = 22:00 the day before in Arizona (no daylight saving).
  assert.equal(gaqlDateTime(NOW, TZ), "2026-12-16 22:00:00");
  assert.match(leadsQuery(NOW, TZ), /creation_date_time >= '2026-12-16 22:00:00'/);
  assert.match(leadsQuery(NOW, TZ), /credit_details\.credit_state/);
  assert.equal(conversationsQuery([]), null);
  assert.equal(conversationsQuery(["x' OR 1=1 --"]), null);
  const q = conversationsQuery(["customers/1/localServicesLeads/2", "customers/1/localServicesLeads/2"])!;
  assert.match(q, /IN \('customers\/1\/localServicesLeads\/2'\)$/);
});

test("since: backfill days, last run minus 1h overlap, first run 2 days", () => {
  assert.equal(sinceFor(NOW, null, 7).toISOString(), "2026-12-10T05:00:00.000Z");
  assert.equal(sinceFor(NOW, new Date("2026-12-17T04:45:00Z")).toISOString(), "2026-12-17T03:45:00.000Z");
  assert.equal(sinceFor(NOW, null).toISOString(), "2026-12-15T05:00:00.000Z");
});

// ── Whole runs with fakes ──
test("run: sends 3 good leads, skips 3, records them, moves last run", async () => {
  const store = fakeStore(); const { ghl, calls } = fakeGhl(); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  assert.deepEqual({ found: r.found, synced: r.synced, skipped: r.skipped, failed: r.failed }, { found: 6, synced: 3, skipped: 3, failed: 0 });
  assert.equal(calls.filter((c) => c.op === "upsert").length, 3);
  assert.equal(calls.filter((c) => c.op === "note").length, 3);
  assert.equal(calls.filter((c) => c.op === "opportunity").length, 0); // no pipeline set
  assert.equal(store.rows.get("9003")!.status, "skipped");
  assert.equal(store.rows.get("9001")!.ghlContactId, "c1");
  assert.equal(store.last()?.toISOString(), NOW.toISOString());
});

test("run twice: nothing is sent again (dedupe)", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  await runSync({ ads, ghl: fakeGhl().ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  const second = fakeGhl();
  const r = await runSync({ ads, ghl: second.ghl, store }, { now: NOW, days: 30, timeZone: TZ, config: CFG });
  assert.equal(r.synced, 0);
  assert.equal(r.already, 6);
  assert.equal(second.calls.length, 0);
});

test("a lead another run is sending isn't sent twice", async () => {
  const store = fakeStore({ "9001": "pending" }); const { ghl, calls } = fakeGhl(); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  assert.equal(r.synced, 2);
  assert.ok(!calls.some((c) => c.op === "upsert" && (c.body as { phone?: string }).phone === "+14805550101"));
});

test("a failure is retried next run and last run doesn't move", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  const bad = fakeGhl({ failFor: "+14805550104" });
  const r1 = await runSync({ ads, ghl: bad.ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  assert.equal(r1.failed, 1);
  assert.equal(store.rows.get("9004")!.status, "failed");
  assert.equal(store.last(), null);
  const good = fakeGhl();
  const r2 = await runSync({ ads, ghl: good.ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  assert.equal(r2.synced, 1);
  assert.equal(good.calls.filter((c) => c.op === "upsert").length, 1);
  assert.equal(store.rows.get("9004")!.status, "synced");
});

test("opportunity only for new contacts when pipeline + stage are set", async () => {
  const store = fakeStore(); const { ads } = fakeAds();
  const { ghl, calls } = fakeGhl({ existingPhone: "+14805550104" });
  await runSync({ ads, ghl, store }, { now: NOW, timeZone: TZ, config: { ...CFG, pipelineId: "p1", stageId: "s1" } });
  const opps = calls.filter((c) => c.op === "opportunity").map((c) => c.body as { name: string; pipelineStageId: string });
  assert.equal(opps.length, 2);
  assert.ok(opps.some((o) => o.name === "Jane Q. Tester - LSA" && o.pipelineStageId === "s1"));
});

test("dry run: builds payloads, calls nothing, writes nothing", async () => {
  const store = fakeStore(); const { ghl, calls } = fakeGhl(); const { ads } = fakeAds();
  const r = await runSync({ ads, ghl, store }, { now: NOW, timeZone: TZ, config: CFG, dryRun: true });
  assert.equal(r.previews.length, 3);
  assert.equal(calls.length, 0);
  assert.equal(store.rows.size, 0);
  assert.equal(store.last(), null);
});

test("conversations failing doesn't stop the run", async () => {
  const store = fakeStore(); const { ghl } = fakeGhl(); const { ads } = fakeAds("conversations");
  const r = await runSync({ ads, ghl, store }, { now: NOW, timeZone: TZ, config: CFG });
  assert.equal(r.synced, 3);
  assert.match(r.conversationsError ?? "", /PERMISSION_DENIED/);
});

test("only read queries are sent to Google", async () => {
  const { ads, queries } = fakeAds();
  await runSync({ ads, ghl: fakeGhl().ghl, store: fakeStore() }, { now: NOW, timeZone: TZ, config: CFG });
  for (const q of queries) assert.match(q, /^SELECT\b/);
});


