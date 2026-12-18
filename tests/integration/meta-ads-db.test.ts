// Local-database test for the Meta spend pull and its use in reports (re-review fixes, 2026-12-18).
// Synthetic rows only: made-up ad accounts 3333333333 / 4444444444, a fake token, a mocked Graph API. Refuses to run
// against anything but a local database. Saves and restores the metaads.* settings it touches.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/meta-ads-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { MetaGet } from "../../src/lib/meta-ads-core";
import { hourlyGraph, type HourSpend } from "../meta-hourly-fake";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
const A = "3333333333", B = "4444444444", P = "itest_meta_";
const FAKE_TOKEN = "itestFakeToken_NotReal_0123456789";
process.env.META_ADS_SYNC_ENABLED = "true";
process.env.META_ADS_ACCESS_TOKEN = FAKE_TOKEN;

let db: typeof import("../../src/lib/db").db;
let meta: typeof import("../../src/lib/meta-ads");
let reports: typeof import("../../src/lib/reports");
let core: typeof import("../../src/lib/meta-ads-core");
const saved = new Map<string, unknown>();
const KEYS = ["metaads.config", "metaads.lastRun", "metaads.lock"];

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/**
 * Mocked Graph API with HOURLY figures (tests/meta-hourly-fake.ts): each campaign's dollars per day are spread over the
 * ad account's 24 hours (cents, remainder on the first hours), so daily totals, account hours and campaign hours all agree
 * unless `mismatchDay` (that day's daily account total says $99). `hourSpend` gives cents per hour directly instead.
 */
function graph(o: { accountId: string; delayMs?: number; mismatchDay?: string; fail?: boolean; errorText?: string; tz?: string; campaigns?: { id: string; name: string; spend: number }[]; hourSpend?: HourSpend }): MetaGet {
  const camps = o.campaigns ?? [{ id: "c1", name: "Turf leads", spend: 10 }];
  const per = (total: number, h: number) => { const c = Math.round(total * 100); return Math.floor(c / 24) + (h < c % 24 ? 1 : 0); };
  return hourlyGraph({
    account: { id: o.accountId, tz: o.tz ?? "America/Phoenix", name: `Synthetic ${o.accountId}` },
    others: [A, B].filter((x) => x !== o.accountId).map((id) => ({ id, tz: "America/Phoenix" })),
    campaigns: camps.map((c) => ({ id: c.id, name: c.name })),
    spend: o.hourSpend ?? ((_d, h, id) => per(camps.find((c) => c.id === id)!.spend, h)),
    delayMs: o.delayMs,
    mutate: (k, rows) => (k === "daily" && o.mismatchDay ? rows.map((r) => (r.date_start === o.mismatchDay ? { ...r, spend: "99.00" } : r)) : rows),
    override: o.fail ? (req) => (req.path.endsWith("/insights") ? { status: 400, body: { error: { code: 1, message: o.errorText ?? "synthetic failure" } } } : undefined) : undefined,
  }).get;
}
const setCfg = (v: unknown) => db.setting.upsert({ where: { key: "metaads.config" }, update: { value: JSON.stringify(v) }, create: { key: "metaads.config", value: JSON.stringify(v) } });
const cfg = async () => meta.getMetaConfig();
const rows = async (acc: string) => db.adSpendDay.aggregate({ where: { platform: "meta_ads", accountId: acc }, _count: true, _sum: { cost: true } });

async function cleanup() {
  await db.adSpendDay.deleteMany({ where: { platform: "meta_ads", accountId: { in: [A, B] } } });
  await db.opportunity.deleteMany({ where: { id: { startsWith: P } } });
  await db.customer.deleteMany({ where: { id: { startsWith: P } } });
  await db.marketingSpend.deleteMany({ where: { id: { startsWith: P } } });
  await db.leadSource.deleteMany({ where: { id: { startsWith: P } } });
  await db.setting.deleteMany({ where: { key: { in: KEYS } } });
}

before(async () => {
  if (!local) return;
  ({ db } = await import("../../src/lib/db"));
  meta = await import("../../src/lib/meta-ads");
  reports = await import("../../src/lib/reports");
  core = await import("../../src/lib/meta-ads-core");
  for (const k of KEYS) { const r = await db.setting.findUnique({ where: { key: k } }); if (r) saved.set(k, r.value); }
  await cleanup();
});
after(async () => {
  if (!local) return;
  await cleanup();
  for (const [k, v] of saved) await db.setting.create({ data: { key: k, value: v as string } });
  await db.$disconnect();
});

test("two Sync now at once: one runs, the other is refused; no duplicates; status isn't overwritten", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  const now = new Date();
  const [r1, r2] = await Promise.all([meta.syncMetaAds(now, graph({ accountId: A, delayMs: 80 })), meta.syncMetaAds(now, graph({ accountId: A, delayMs: 80 }))]);
  const okRuns = [r1, r2].filter((r) => r.ok), refused = [r1, r2].filter((r) => !r.ok);
  assert.equal(okRuns.length, 1); assert.equal(refused.length, 1);
  assert.match(refused[0].error!, /already running/);
  const t = await rows(A); assert.equal(t._count, 30); assert.equal(Number(t._sum.cost), 300);
  const last = await meta.getMetaLastRun(); assert.equal(last?.ok, true, "the refused press didn't overwrite the status");
  assert.equal(await db.setting.count({ where: { key: "metaads.lock" } }), 0, "lock released");
});

test("a stale lock (crashed pull) is taken over after 10 minutes; a fresh one is respected", { skip: !local && "not a local database" }, async () => {
  await db.setting.create({ data: { key: "metaads.lock", value: JSON.stringify({ id: "old", at: Date.now() - 11 * 60_000 }) } });
  assert.equal((await meta.syncMetaAds(new Date(), graph({ accountId: A }))).ok, true);
  await db.setting.create({ data: { key: "metaads.lock", value: JSON.stringify({ id: "fresh", at: Date.now() }) } });
  assert.match((await meta.syncMetaAds(new Date(), graph({ accountId: A }))).error!, /already running/);
  await db.setting.deleteMany({ where: { key: "metaads.lock" } });
});

test("coverage: only days Meta's account total confirms; a mismatch day is taken out of coverage", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  const now = new Date();
  const w = core.metaSyncWindow(now, "America/Phoenix");
  await meta.syncMetaAds(now, graph({ accountId: A }));
  assert.deepEqual((await cfg()).synced, [w]);
  const bad = addDays(w.to, -3);
  const r = await meta.syncMetaAds(now, graph({ accountId: A, mismatchDay: bad }));
  assert.equal(r.ok, true); assert.equal(r.mismatch, 1); assert.equal(r.confirmed, 29);
  assert.deepEqual((await cfg()).synced, [{ from: w.from, to: addDays(bad, -1) }, { from: addDays(bad, 1), to: w.to }]);
});

test("failed pull: rows and coverage untouched; the real token never ends up in the saved error", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  await meta.syncMetaAds(new Date(), graph({ accountId: A }));
  const before = { rows: await rows(A), synced: (await cfg()).synced };
  const r = await meta.syncMetaAds(new Date(), graph({ accountId: A, fail: true, errorText: `bad request with ${FAKE_TOKEN} in it` }));
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.error!, new RegExp(FAKE_TOKEN));
  const last = await db.setting.findUnique({ where: { key: "metaads.lastRun" } });
  assert.doesNotMatch(JSON.stringify(last?.value), new RegExp(FAKE_TOKEN));
  assert.deepEqual({ rows: await rows(A), synced: (await cfg()).synced }, before);
});

test("account switched during a pull: no coverage for the new account; status says which account it was for", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  const p = meta.syncMetaAds(new Date(), graph({ accountId: A, delayMs: 150 }));
  await new Promise((r) => setTimeout(r, 60));
  await setCfg({ accountId: B, synced: [] });
  const r = await p;
  assert.match(r.error ?? "", /changed during the pull/);
  assert.deepEqual((await cfg()).synced, []);
  assert.equal(r.accountId, A);
  const st = await meta.metaStatus();
  assert.equal(st.lastRun, null, "a pull for account A isn't shown as account B's status");
});

test("reports: Meta spend only for the lead source the Owner picked (by id); never doubled, never matched by name", { skip: !local && "not a local database" }, async () => {
  const now = new Date();
  const today = core.dayIn(now, "America/Phoenix"), yesterday = addDays(today, -1), month = yesterday.slice(0, 7);
  const w = core.metaSyncWindow(now, "America/Phoenix");
  if (w.from > `${month}-01`) return; // the 31st: the window doesn't reach the 1st of yesterday's month
  const stage = await db.pipelineStage.findFirst({ where: { pipeline: "SALES" } });
  // A source deliberately NOT named "Meta", plus the seeded "Meta" source (if any) gets typed spend too.
  const fb = await db.leadSource.create({ data: { id: P + "fb", name: "itest Facebook ads" } });
  await db.marketingSpend.create({ data: { id: P + "ms", leadSourceId: fb.id, month, amount: 999 } });
  for (const i of [1, 2, 3]) {
    await db.customer.create({ data: { id: `${P}c${i}`, displayName: `Itest Meta ${i}` } });
    await db.opportunity.create({ data: { id: `${P}o${i}`, title: `o${i}`, customerId: `${P}c${i}`, stageId: stage!.id, leadSourceId: fb.id, campaign: i < 3 ? "Turf leads" : null, createdAt: new Date(`${month}-01T19:00:00Z`) } });
  }
  await setCfg({ accountId: A, synced: [] });
  await meta.syncMetaAds(now, graph({ accountId: A }));
  const period = reports.reportPeriod("custom", `${month}-01`, yesterday, now);
  const days = Math.round((Date.parse(`${yesterday}T00:00:00Z`) - Date.parse(`${month}-01T00:00:00Z`)) / 864e5) + 1;
  const metaSpend = days * 10;
  const pick = (r: Awaited<ReturnType<typeof reports.leadSourceReport>>) => ({ fb: r.rows.find((x) => x.id === fb.id), metaRow: r.rows.find((x) => x.name === "Meta" && x.syncedFrom === "meta"), total: r.total.spend });

  // Not picked: typed spend only, no Meta row anywhere, flag shown.
  let r = await reports.leadSourceReport(period);
  let x = pick(r);
  assert.equal(x.fb?.spend, 999); assert.equal(x.fb?.syncedSpend, 0); assert.equal(x.metaRow, undefined);
  assert.equal(r.meta.leadSourceId, null); assert.ok(r.meta.accountId);

  // Picked (the oddly named source): Meta replaces typed for that source only; total counts it once.
  await meta.saveMetaLeadSource(fb.id, "itest");
  r = await reports.leadSourceReport(period);
  x = pick(r);
  assert.equal(x.fb?.spend, metaSpend); assert.equal(x.fb?.syncedFrom, "meta"); assert.equal(x.fb?.typedIgnored, 999);
  assert.equal(x.metaRow, undefined, "no extra 'Meta' row");
  assert.ok(r.meta.settlingMonths.includes(month), "recent month flagged as may still change");

  // Lead costs: shares add up to the spend, never more; every Meta row labelled as an average.
  const lc = await reports.leadCostReport(period);
  const mine = lc.rows.filter((row) => row.oppId.startsWith(P));
  assert.equal(mine.length, 3);
  const sum = Math.round(mine.reduce((a, row) => a + (row.cost ?? 0), 0) * 100) / 100;
  assert.ok(sum <= metaSpend + 0.03, `shares ${sum} ≤ spend ${metaSpend}`);
  for (const row of mine.filter((m) => m.cost !== null)) assert.match(row.basisLabel, /^Average.*Not this lead's own price/);
});

test("API version: a bad or old override blocks before any call; nothing saved", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  const before = { rows: await rows(A), synced: (await cfg()).synced };
  for (const v of ["v26.0", "latest", "v27.0/../me"]) {
    process.env.META_GRAPH_API_VERSION = v;
    let calls = 0;
    const r = await meta.syncMetaAds(new Date(), async (req) => { calls++; return graph({ accountId: A })(req); });
    assert.equal(r.ok, false); assert.match(r.error!, /META_GRAPH_API_VERSION/); assert.equal(calls, 0, `no call made for ${v}`);
    assert.match((await meta.metaBlocked()) ?? "", /META_GRAPH_API_VERSION/);
  }
  delete process.env.META_GRAPH_API_VERSION;
  assert.deepEqual(meta.metaGraphVersion(), { ok: true, version: "v27.0" });
  assert.deepEqual({ rows: await rows(A), synced: (await cfg()).synced }, before, "nothing changed");
});

test("API version headers: a warning fails the pull, is saved cleaned and token-masked, and changes nothing", { skip: !local && "not a local database" }, async () => {
  await setCfg({ accountId: A, synced: [] });
  const okRun = await meta.syncMetaAds(new Date(), async (req) => ({ ...(await graph({ accountId: A })(req)), requested: "v27.0", served: "v27.0" }));
  assert.equal(okRun.ok, true); assert.equal(okRun.requestedVersion, "v27.0"); assert.equal(okRun.servedVersion, "v27.0"); assert.equal(okRun.versionWarning, undefined);
  const before = { rows: await rows(A), synced: (await cfg()).synced };
  // Warning only on the account-total reply, carrying the fake token and control characters.
  const r = await meta.syncMetaAds(new Date(), async (req) => {
    const base = { ...(await graph({ accountId: A })(req)), requested: "v27.0", served: "v27.0" };
    return req.params?.level === "account" ? { ...base, warning: `upgraded\r\nto v28.0 ${FAKE_TOKEN}` } : base;
  });
  assert.equal(r.ok, false); assert.match(r.error!, /version warning/);
  assert.ok(r.versionWarning && /upgraded to v28\.0/.test(r.versionWarning), r.versionWarning ?? "");
  const saved = JSON.stringify((await db.setting.findUnique({ where: { key: "metaads.lastRun" } }))?.value);
  assert.doesNotMatch(saved, new RegExp(FAKE_TOKEN)); assert.doesNotMatch(saved, /\\r|\\n/);
  assert.deepEqual({ rows: await rows(A), synced: (await cfg()).synced }, before, "nothing changed");
  // Another served version also fails the pull.
  const r2 = await meta.syncMetaAds(new Date(), async (req) => ({ ...(await graph({ accountId: A })(req)), requested: "v27.0", served: "v28.0" }));
  assert.equal(r2.ok, false); assert.match(r2.error!, /answered on v28\.0/); assert.equal(r2.servedVersion, "v28.0");
  assert.deepEqual({ rows: await rows(A), synced: (await cfg()).synced }, before);
});

test("time zone: Meta figures only with a Meta-confirmed zone on Arizona's clock; otherwise typed spend, plain averages, a reason", { skip: !local && "not a local database" }, async () => {
  const now = new Date();
  const today = core.dayIn(now, "America/Phoenix"), yesterday = addDays(today, -1), month = yesterday.slice(0, 7);
  const w = core.metaSyncWindow(now, "America/Phoenix");
  if (w.from > `${month}-01`) return; // the 31st: the window doesn't reach the 1st of yesterday's month
  const stage = await db.pipelineStage.findFirst({ where: { pipeline: "SALES" } });
  const zs = await db.leadSource.create({ data: { id: P + "zs", name: "itest Meta zone source" } });
  await db.marketingSpend.create({ data: { id: P + "zms", leadSourceId: zs.id, month, amount: 600 } });
  for (const i of [1, 2, 3]) {
    await db.customer.create({ data: { id: `${P}zc${i}`, displayName: `Itest Zone ${i}` } });
    await db.opportunity.create({ data: { id: `${P}zo${i}`, title: `zo${i}`, customerId: `${P}zc${i}`, stageId: stage!.id, leadSourceId: zs.id, campaign: i < 3 ? "Turf leads" : null, createdAt: new Date(`${month}-01T19:00:00Z`) } });
  }
  const period = reports.reportPeriod("custom", `${month}-01`, yesterday, now);
  const days = Math.round((Date.parse(`${yesterday}T00:00:00Z`) - Date.parse(`${month}-01T00:00:00Z`)) / 864e5) + 1;
  const row = async () => (await reports.leadSourceReport(period)).rows.find((x) => x.id === zs.id)!;
  const costs = async () => (await reports.leadCostReport(period)).rows.filter((r) => r.oppId.startsWith(P + "zo"));

  // A Phoenix account pulled by Meta: zone confirmed, Meta's spend replaces the typed box.
  await setCfg({ accountId: A, synced: [], leadSourceId: zs.id });
  await meta.syncMetaAds(now, graph({ accountId: A }));
  assert.equal((await cfg()).timeZoneFrom, "meta"); assert.equal((await cfg()).dayBasis, "arizona-hourly");
  assert.equal((await row()).syncedFrom, "meta"); assert.equal((await row()).spend, days * 10);

  // Bad zones: nothing from Meta, typed $600 stays typed, the reason is given, Meta leads get plain source averages (no
  // "Meta spend" label, no $0), and their sum stays within the typed spend.
  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["saved before this change (not confirmed)", { timeZone: "America/Phoenix", timeZoneFrom: undefined }, /wasn't confirmed/],
    ["confirmed by something else", { timeZone: "America/Phoenix", timeZoneFrom: "google" }, /wasn't confirmed/],
    ["missing", { timeZone: undefined, timeZoneFrom: "meta" }, /doesn't have the Meta ad account's time zone/],
    ["unknown", { timeZone: "Not/AZone", timeZoneFrom: "meta" }, /isn't a time zone RyzeOS recognises/],
    ["Sydney, older daily data", { timeZone: "Australia/Sydney", timeZoneFrom: "meta", dayBasis: null }, /doesn't keep Arizona time[\s\S]*Sync now rebuilds/],
    ["Phoenix, older daily data saved before the zone was confirmed", { timeZone: "America/Phoenix", timeZoneFrom: undefined, dayBasis: null }, /wasn't confirmed/],
  ];
  const good = await cfg();
  for (const [name, patch, why] of bad) {
    await setCfg({ ...good, ...patch });
    const r = await reports.leadSourceReport(period);
    const z = r.rows.find((x) => x.id === zs.id)!;
    assert.match(r.meta.zoneProblem ?? "", why, name);
    assert.equal(z.spend, 600, `${name}: typed spend`); assert.notEqual(z.syncedFrom, "meta", name);
    const c = await costs();
    assert.equal(c.length, 3);
    for (const x of c) { assert.ok(x.cost === null || x.cost > 0, `${name}: no $0`); assert.doesNotMatch(x.basisLabel, /Meta spend|this campaign's Meta/, `${name}: no Meta label`); }
    assert.ok(c.reduce((a, x) => a + (x.cost ?? 0), 0) <= 600 + 1e-9, `${name}: within typed spend`);
    const st = await meta.metaStatus(); // never throws on a bad zone
    assert.match(st.zoneProblem ?? "", why, `${name}: card says why`);
    if (name === "unknown" || name === "missing") assert.deepEqual(st.missingDays, [], `${name}: no guessed window`);
  }

  // The ad account's zone changes between pulls: older coverage (counted in the old zone) is dropped, not kept.
  const old = { from: addDays(w.from, -40), to: addDays(w.from, -35) };
  await setCfg({ ...good, synced: [old, ...(good.synced ?? [])] });
  await meta.syncMetaAds(now, graph({ accountId: A, tz: "America/Los_Angeles" }));
  const after = await cfg();
  assert.equal(after.timeZone, "America/Los_Angeles"); assert.equal(after.timeZoneFrom, "meta");
  assert.ok(!(after.synced ?? []).some((r) => r.from <= old.to && r.to >= old.from), "old-zone coverage dropped");
  // Hourly data is on Arizona days, so a Los Angeles account no longer blocks Reports (even in winter).
  assert.equal(after.dayBasis, "arizona-hourly");
  assert.equal((await reports.leadSourceReport(period)).meta.zoneProblem, null);
  // Picking the same account again when Meta lists another zone clears coverage and un-confirms the zone.
  await setCfg({ ...good });
});

test("Meta campaign names: 'Meta · X' matches the one campaign X; two Meta campaigns named X stay unmatched; totals unchanged", { skip: !local && "not a local database" }, async () => {
  const now = new Date();
  const today = core.dayIn(now, "America/Phoenix"), yesterday = addDays(today, -1), month = yesterday.slice(0, 7);
  const w = core.metaSyncWindow(now, "America/Phoenix");
  if (w.from > `${month}-01`) return;
  const stage = await db.pipelineStage.findFirst({ where: { pipeline: "SALES" } });
  const cs = await db.leadSource.create({ data: { id: P + "cs", name: "itest Meta campaigns source" } });
  const deals: [string | null][] = [["Meta · Boundless V2"], ["meta/boundless v2 / ad 3"], [null]];
  for (const [i, [campaign]] of deals.entries()) {
    await db.customer.create({ data: { id: `${P}cc${i}`, displayName: `Itest Camp ${i}` } });
    await db.opportunity.create({ data: { id: `${P}co${i}`, title: `co${i}`, customerId: `${P}cc${i}`, stageId: stage!.id, leadSourceId: cs.id, campaign, createdAt: new Date(`${month}-01T19:00:00Z`) } });
  }
  const period = reports.reportPeriod("custom", `${month}-01`, yesterday, now);
  const days = Math.round((Date.parse(`${yesterday}T00:00:00Z`) - Date.parse(`${month}-01T00:00:00Z`)) / 864e5) + 1;
  const rowsOf = async () => (await reports.leadCostReport(period)).rows.filter((r) => r.oppId.startsWith(P + "co")).sort((a, b) => a.oppId.localeCompare(b.oppId));
  const sumOf = (rs: { cost: number | null }[]) => Math.round(rs.reduce((a, r) => a + (r.cost ?? 0), 0) * 100) / 100;

  // One campaign called "Boundless V2" ($6/day) + "Turf leads" ($4/day).
  await setCfg({ accountId: A, synced: [], leadSourceId: cs.id });
  await db.adSpendDay.deleteMany({ where: { platform: "meta_ads", accountId: A } });
  await meta.syncMetaAds(now, graph({ accountId: A, campaigns: [{ id: "b1", name: "Boundless V2", spend: 6 }, { id: "t1", name: "Turf leads", spend: 4 }] }));
  let r = await rowsOf();
  const spend = days * 10;
  assert.equal((await reports.leadSourceReport(period)).rows.find((x) => x.id === cs.id)?.spend, spend, "source spend = Meta's total");
  assert.deepEqual(r.map((x) => x.basis), ["campaign_avg", "campaign_avg", "source_avg"]);
  assert.equal(r[0].cost, Math.floor(days * 6 / 2 * 100) / 100); assert.match(r[0].basisLabel, /this campaign's Meta spend/);
  assert.equal(r[2].cost, days * 4, "the rest (Turf leads' spend, unmatched) goes to the other lead");
  assert.ok(sumOf(r) <= spend);

  // Two different Meta campaigns both named "Boundless V2": no deal is tied to either; all three share the rest.
  await db.adSpendDay.deleteMany({ where: { platform: "meta_ads", accountId: A } });
  await setCfg({ accountId: A, synced: [], leadSourceId: cs.id });
  await meta.syncMetaAds(now, graph({ accountId: A, campaigns: [{ id: "b1", name: "Boundless V2", spend: 6 }, { id: "b2", name: "Boundless V2", spend: 4 }] }));
  r = await rowsOf();
  assert.deepEqual(r.map((x) => x.basis), ["source_avg", "source_avg", "source_avg"], "ambiguous campaign → unmatched");
  for (const x of r) { assert.equal(x.cost, Math.floor(spend / 3 * 100) / 100); assert.doesNotMatch(x.basisLabel, /this campaign's/); }
  assert.ok(sumOf(r) <= spend);
  assert.equal((await reports.leadSourceReport(period)).rows.find((x) => x.id === cs.id)?.spend, spend, "source spend unchanged by matching");
});

test("large numeric-string campaign ids (v27): saved distinct in the database, same name → deals stay unmatched", { skip: !local && "not a local database" }, async () => {
  const now = new Date();
  const today = core.dayIn(now, "America/Phoenix"), yesterday = addDays(today, -1), month = yesterday.slice(0, 7);
  const w = core.metaSyncWindow(now, "America/Phoenix");
  if (w.from > `${month}-01`) return;
  const ID1 = "120210000000000001", ID2 = "120210000000000002";
  const ls = await db.leadSource.upsert({ where: { id: P + "cs" }, update: {}, create: { id: P + "cs", name: "itest Meta campaigns source" } });
  await db.adSpendDay.deleteMany({ where: { platform: "meta_ads", accountId: A } });
  await setCfg({ accountId: A, synced: [], leadSourceId: ls.id });
  const r = await meta.syncMetaAds(now, graph({ accountId: A, campaigns: [{ id: ID1, name: "Boundless V2", spend: 6 }, { id: ID2, name: "Boundless V2", spend: 4 }] }));
  assert.equal(r.ok, true); assert.equal(r.confirmed, 30);
  const saved = await db.adSpendDay.groupBy({ by: ["campaignId"], where: { platform: "meta_ads", accountId: A }, _sum: { cost: true }, _count: true });
  assert.deepEqual(saved.map((x) => x.campaignId).sort(), [ID1, ID2], "both ids saved exactly, not merged or rounded");
  assert.deepEqual(saved.sort((a, b) => a.campaignId.localeCompare(b.campaignId)).map((x) => [x._count, Number(x._sum.cost)]), [[30, 180], [30, 120]]);
  const period = reports.reportPeriod("custom", `${month}-01`, yesterday, now);
  const mine = (await reports.leadCostReport(period)).rows.filter((x) => x.oppId.startsWith(P + "co"));
  if (mine.length) for (const x of mine) { assert.notEqual(x.basis, "campaign_avg", "same-name collision never matches"); assert.doesNotMatch(x.basisLabel, /this campaign's/); }
});

test("hourly pull, Los Angeles account in winter: older daily coverage is dropped once, every 11 PM lands on the next Arizona day in Reports", { skip: !local && "not a local database" }, async () => {
  const now = new Date();
  const today = core.dayIn(now, "America/Phoenix"), yesterday = addDays(today, -1), month = yesterday.slice(0, 7);
  const w = core.metaSyncWindow(now, "America/Phoenix");
  const LA = "America/Los_Angeles";
  const { zoneMatchesArizona } = await import("../../src/lib/google-ads-core");
  if (w.from > `${month}-01` || zoneMatchesArizona(LA, `${month}-01`, yesterday)) return; // needs a whole winter month to yesterday
  const ls = await db.leadSource.upsert({ where: { id: P + "la" }, update: {}, create: { id: P + "la", name: "itest Meta LA source" } });
  await db.adSpendDay.deleteMany({ where: { platform: "meta_ads", accountId: A } });
  // Older data saved on Los Angeles days (before the hourly pull): coverage + a row on a day the new window re-pulls.
  const oldRange = { from: addDays(w.from, -60), to: addDays(w.from, -50) };
  await db.adSpendDay.create({ data: { platform: "meta_ads", accountId: A, date: addDays(w.to, -2), campaignId: "old", campaignName: "Old daily row", cost: 777, clicks: 0, impressions: 0, conversions: 0, sourceName: "Meta", syncedAt: now } });
  await setCfg({ accountId: A, synced: [oldRange, w], timeZone: LA, timeZoneFrom: "meta", leadSourceId: ls.id });
  assert.match((await reports.leadSourceReport(reports.reportPeriod("custom", `${month}-01`, yesterday, now))).meta.zoneProblem ?? "", /doesn't keep Arizona time[\s\S]*Sync now/, "older daily data: still blocked, with the hint");
  // $1 every hour, and at 11 PM as many dollars as the day of the month: Arizona day D = $23 + (D-1)'s day of month.
  const dom = (d: string) => Number(d.slice(8, 10));
  const r = await meta.syncMetaAds(now, graph({ accountId: A, tz: LA, hourSpend: (d, h) => (h === 23 ? dom(d) * 100 : 100) }));
  assert.equal(r.ok, true, r.error ?? ""); assert.equal(r.dayBasis, "arizona-hourly"); assert.equal(r.mismatch, 0); assert.equal(r.noTotal, 0);
  assert.equal(r.pulledFrom, addDays(w.from, -1));
  const c = await cfg();
  assert.equal(c.dayBasis, "arizona-hourly");
  assert.ok(!(c.synced ?? []).some((x) => x.from <= oldRange.to && x.to >= oldRange.from), "older daily coverage dropped");
  assert.equal(await db.adSpendDay.count({ where: { platform: "meta_ads", accountId: A, campaignId: "old" } }), 0, "older row on a re-pulled day replaced");
  if (r.incomplete) return; // between Arizona midnight and Los Angeles midnight yesterday isn't over in LA yet
  const period = reports.reportPeriod("custom", `${month}-01`, yesterday, now);
  let expected = 0;
  for (let d = `${month}-01`; d <= yesterday; d = addDays(d, 1)) expected += 23 + dom(addDays(d, -1));
  const rep = await reports.leadSourceReport(period);
  assert.equal(rep.meta.zoneProblem, null);
  const row = rep.rows.find((x) => x.id === ls.id)!;
  assert.equal(row.syncedFrom, "meta"); assert.equal(row.spend, expected, "the 1st gets the last day of the previous month's 11 PM");
  const first = await db.adSpendDay.findFirst({ where: { platform: "meta_ads", accountId: A, date: `${month}-01` } });
  assert.equal(Number(first?.cost), 23 + dom(addDays(`${month}-01`, -1)));
});
