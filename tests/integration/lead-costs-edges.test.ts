// Local-database test for Lead costs at the edges of a report period (David 2026-12-17, point 5).
// Synthetic rows only, in a made-up Google account; refuses to run against anything but a local database.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/lead-costs-edges.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
const ACCOUNT = "5550001111";
const P = "itest_edge_";

let db: typeof import("../../src/lib/db").db;
let leadCostReport: typeof import("../../src/lib/reports").leadCostReport;
let leadSourceReport: typeof import("../../src/lib/reports").leadSourceReport;
let savedConfig: unknown = undefined;

const az = (s: string) => new Date(`${s}-07:00`);
// Synced: Oct 1 – Nov 20, a gap Nov 21–23, then Nov 24 to yesterday (Arizona), so the test works whatever day it runs.
const azToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
const yesterday = new Date(Date.parse(`${azToday}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const SYNCED = [{ from: "2026-10-01", to: "2026-11-20" }, { from: "2026-11-24", to: yesterday }];
async function cleanup() {
  await db.lsaLead.deleteMany({ where: { googleId: { startsWith: P } } });
  await db.adSpendDay.deleteMany({ where: { accountId: ACCOUNT } });
  await db.opportunity.deleteMany({ where: { id: { startsWith: P } } });
  await db.customer.deleteMany({ where: { id: { startsWith: P } } });
}

before(async () => {
  if (!local) return;
  ({ db } = await import("../../src/lib/db"));
  ({ leadCostReport, leadSourceReport } = await import("../../src/lib/reports"));
  await cleanup();
  const cfg = await db.setting.findUnique({ where: { key: "googleads.config" } });
  savedConfig = cfg ? cfg.value : null;
  await db.setting.upsert({ where: { key: "googleads.config" }, update: { value: JSON.stringify({ customerId: ACCOUNT, loginCustomerId: "", timeZone: "America/Phoenix", timeZoneFrom: "google", synced: SYNCED }) },
    create: { key: "googleads.config", value: JSON.stringify({ customerId: ACCOUNT, loginCustomerId: "", timeZone: "America/Phoenix", timeZoneFrom: "google", synced: SYNCED }) } });
  const lsaSource = await db.leadSource.findFirst({ where: { name: "Google LSA" } });
  const stage = await db.pipelineStage.findFirst();
  assert.ok(lsaSource && stage, "seeded lead sources and stages");
  const cust = (id: string, name: string, ph: string) => db.customer.create({ data: { id: P + id, displayName: name, phone: ph } });
  const deal = (id: string, c: string, at: string) => db.opportunity.create({ data: { id: P + id, title: id, customerId: P + c, stageId: stage!.id, leadSourceId: lsaSource!.id, createdAt: az(at) } });
  const lead = (id: string, c: string | null, at: string, ph: string) => db.lsaLead.create({ data: { googleId: P + id, accountId: ACCOUNT, charged: true, receivedAt: az(at), phone: ph, name: id, customerId: c ? P + c : null } });
  // Start edge: deal Nov 28 (before the period) has two leads: Nov 25 (before) and Dec 2 (inside).
  await cust("start", "Edge Start", "(480) 555-7001"); await deal("start_deal", "start", "2026-11-28T10:00:00");
  await lead("start_out", "start", "2026-11-25T10:00:00", "+14805557001"); await lead("start_in", "start", "2026-12-02T10:00:00", "+14805557001");
  // End edge: lead Dec 15 (inside); its deal Dec 20 and a second lead Dec 24 are after the period.
  await cust("end", "Edge End", "(480) 555-7002"); await deal("end_deal", "end", "2026-12-20T10:00:00");
  await lead("end_in", "end", "2026-12-15T10:00:00", "+14805557002"); await lead("end_out", "end", "2026-12-24T10:00:00", "+14805557002");
  // Deal inside, competing leads on both sides of the period start: Nov 27 (outside) and Dec 5 (inside).
  await cust("mid", "Edge Mid", "(480) 555-7003"); await deal("mid_deal", "mid", "2026-12-02T12:00:00");
  await lead("mid_out", "mid", "2026-11-27T10:00:00", "+14805557003"); await lead("mid_in", "mid", "2026-12-05T10:00:00", "+14805557003");
  // Control: one lead, one deal, both inside: matched, not listed.
  await cust("ok", "Edge Ok", "(480) 555-7004"); await deal("ok_deal", "ok", "2026-12-10T10:00:00");
  await lead("ok_lead", "ok", "2026-12-10T09:00:00", "+14805557004");
  // Google LSA deals with no LSA lead anywhere: one whose 14 days before cross the Nov 21–23 gap, one whose 14 days
  // after reach past yesterday (today/future not pulled).
  await cust("gap", "Edge Gap", "(480) 555-7005"); await deal("gap_deal", "gap", "2026-12-03T10:00:00");
  await cust("fut", "Edge Future", "(480) 555-7006"); await deal("fut_deal", "fut", "2026-12-12T10:00:00");
  // Google Ads, mixed: campaign "Itest Camp" $200 with two matched deals, campaign "Itest Other" $100 with none.
  // Two Google Ads deals without a campaign, and a Meta deal whose campaign text happens to match.
  const gads = await db.leadSource.upsert({ where: { name: "Google Ads" }, update: {}, create: { name: "Google Ads", channel: "google" } });
  const meta = await db.leadSource.findFirst({ where: { name: "Meta" } });
  const sdeal = (id: string, c: string, src: string, campaign: string | null) => db.opportunity.create({ data: { id: P + id, title: id, customerId: P + c, stageId: stage!.id, leadSourceId: src, campaign, createdAt: az("2026-12-06T10:00:00") } });
  await cust("g", "Edge Gads", "(480) 555-7007");
  await sdeal("g_c1", "g", gads.id, "Itest Camp / ad 1"); await sdeal("g_c2", "g", gads.id, "Itest Camp"); await sdeal("g_o1", "g", gads.id, null); await sdeal("g_o2", "g", gads.id, null);
  if (meta) await sdeal("m_c", "g", meta.id, "Itest Camp");
  await db.adSpendDay.createMany({ data: [
    { platform: "google_ads", accountId: ACCOUNT, date: "2026-12-05", campaignId: "901", campaignName: "Itest Camp", sourceName: "Google Ads", cost: 200 },
    { platform: "google_ads", accountId: ACCOUNT, date: "2026-12-05", campaignId: "902", campaignName: "Itest Other", sourceName: "Google Ads", cost: 100 },
  ] });
});

after(async () => {
  if (!local) return;
  await cleanup();
  if (savedConfig === null) await db.setting.deleteMany({ where: { key: "googleads.config" } });
  else await db.setting.update({ where: { key: "googleads.config" }, data: { value: savedConfig as string } });
});

test("competitors just outside both period edges are seen; nothing is reused or hidden", { skip: !local && "needs a local DATABASE_URL" }, async () => {
  const r = await leadCostReport({ key: "custom", label: "Dec 1–16", fromDay: "2026-12-01", toDay: "2026-12-16", span: { gte: az("2026-12-01T00:00:00"), lt: az("2026-12-17T00:00:00") } } as Parameters<typeof leadCostReport>[0]);
  const why = new Map(r.unmatched.filter((u) => u.googleId.startsWith(P)).map((u) => [u.googleId.slice(P.length), u.reason]));
  // Leads inside the period whose competitor is outside it are listed, not silently matched.
  assert.equal(why.get("start_in"), "More than one LSA lead could be the same deal", "start edge");
  assert.equal(why.get("end_in"), "More than one LSA lead could be the same deal", "end edge");
  assert.equal(why.get("mid_in"), "More than one LSA lead could be the same deal", "deal inside, competitor before the start");
  // Leads outside the period aren't listed (they belong to other periods).
  for (const k of ["start_out", "end_out", "mid_out"]) assert.equal(why.has(k), false, `${k} is outside the period`);
  // The control is matched, so it isn't listed, and its deal is costed as LSA.
  assert.equal(why.has("ok_lead"), false);
  const row = (id: string) => r.rows.find((x) => x.oppId === P + id);
  assert.equal(row("ok_deal")!.basis === "lsa_avg" || row("ok_deal")!.basis === "lsa_no_avg", true);
  // The inside deal with competitors on both sides of the start is uncertain, with no cost.
  assert.equal(row("mid_deal")!.basis, "lsa_uncertain"); assert.equal(row("mid_deal")!.cost, null);
  // Gap inside the 14 days before: no "no lead" claim at all, and never a known $0.
  assert.notEqual(row("gap_deal")!.basis, "lsa_no_record"); assert.notEqual(row("gap_deal")!.cost, 0);
  assert.doesNotMatch(row("gap_deal")!.basisLabel, /no LSA lead/);
  // 14 days after reach past yesterday: the claim names Nov 28 to the last pulled day and says later days aren't pulled; no cost.
  const fut = row("fut_deal")!;
  if (yesterday >= "2026-12-26") { assert.equal(fut.basis, "lsa_no_record"); assert.doesNotMatch(fut.basisLabel, /aren't pulled yet/); }
  else {
    assert.equal(fut.basis, "lsa_no_record"); assert.equal(fut.cost, null);
    const last = new Date(`${yesterday}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    assert.equal(fut.basisLabel, `Marked Google LSA, but Google has no LSA lead for this customer from Nov 28 to ${last} (days after that aren't pulled yet, so a lead may still show up), so no cost`);
  }
  assert.deepEqual(r.rows.filter((x) => x.oppId.startsWith(P) && x.cost === 0).map((x) => `${x.oppId} ${x.basisLabel}`), [], "no synthetic deal shows a known $0");
  // Google Ads mixed: campaign-matched deals take $200 ÷ 2; every other Google Ads lead splits only the $100 left.
  assert.equal(row("g_c1")!.basis, "campaign_avg"); assert.equal(row("g_c1")!.cost, 100); assert.equal(row("g_c2")!.cost, 100);
  const gRows = r.rows.filter((x) => x.source === "Google Ads");
  const others = gRows.filter((x) => x.basis !== "campaign_avg");
  const each = Math.floor((100 / others.length) * 100 + 1e-6) / 100;
  for (const x of others) { assert.equal(x.basis, "source_rest", x.oppId); assert.equal(x.cost, each, x.oppId); }
  assert.ok(gRows.reduce((a, x) => a + (x.cost ?? 0), 0) <= 300 + 1e-9, "Google Ads rows never add up to more than Google's $300");
  // Another source's lead never takes Google campaign spend, even with a matching campaign name.
  if (row("m_c")) assert.notEqual(row("m_c")!.basis, "campaign_avg");
  // Deals outside the period aren't rows.
  assert.equal(row("start_deal"), undefined); assert.equal(row("end_deal"), undefined);
});

const DEC = { key: "custom", label: "Dec 1–16", fromDay: "2026-12-01", toDay: "2026-12-16", span: { gte: az("2026-12-01T00:00:00"), lt: az("2026-12-17T00:00:00") } };

for (const [label, zone] of [["Los Angeles in December (UTC-8)", { timeZone: "America/Los_Angeles", timeZoneFrom: "google" }], ["an unknown zone", { timeZone: "Mars/Base", timeZoneFrom: "google" }],
  ["a zone Google never confirmed", { timeZone: "America/Phoenix" }], ["no zone saved", {}]] as const) {
  test(`Google account zone is ${label}: no Google figures, typed spend only, no $0, and the reason is given`, { skip: !local && "needs a local DATABASE_URL" }, async () => {
    await db.setting.update({ where: { key: "googleads.config" }, data: { value: JSON.stringify({ customerId: ACCOUNT, loginCustomerId: "", ...zone, synced: SYNCED }) } });
    try {
      const period = DEC as Parameters<typeof leadCostReport>[0];
      const src = await leadSourceReport(period);
      assert.ok(src.google.zoneProblem, "reason shown");
      assert.equal(src.google.coveredMonths.length, 0, "no month is taken from Google");
      for (const row of src.rows) { assert.equal(row.syncedSpend, 0, row.name); assert.equal(row.typedIgnored, 0, row.name); }
      const r = await leadCostReport(period);
      assert.equal(r.google.zoneProblem, src.google.zoneProblem);
      assert.equal(r.unmatched.length, 0, "Google's LSA leads aren't used");
      const mine = r.rows.filter((x) => x.oppId.startsWith(P));
      assert.ok(mine.length >= 6);
      for (const x of mine) {
        assert.ok(!/^lsa_|campaign_avg/.test(x.basis), `${x.oppId}: ${x.basis} uses Google data`);
        assert.notEqual(x.cost, 0, `${x.oppId} shows a known $0`);
        assert.ok(["source_avg", "none", "source_rest", "source_spent"].includes(x.basis), `${x.oppId}: ${x.basis}`);
      }
      // Mixed sources: every source's rows stay within its typed spend.
      const bySource = new Map<string, number>();
      for (const x of r.rows) bySource.set(x.source, (bySource.get(x.source) ?? 0) + (x.cost ?? 0));
      for (const s of src.rows) assert.ok((bySource.get(s.name) ?? 0) <= s.spend + 1e-6, `${s.name}: rows ${bySource.get(s.name)} > typed ${s.spend}`);
    } finally {
      await db.setting.update({ where: { key: "googleads.config" }, data: { value: JSON.stringify({ customerId: ACCOUNT, loginCustomerId: "", timeZone: "America/Phoenix", timeZoneFrom: "google", synced: SYNCED }) } });
    }
  });
}
