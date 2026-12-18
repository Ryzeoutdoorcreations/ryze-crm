// Local-database test for the Meta spend pull and its use in reports (re-review fixes, 2026-12-18).
// Synthetic rows only: made-up ad accounts 3333333333 / 4444444444, a fake token, a mocked Graph API. Refuses to run
// against anything but a local database. Saves and restores the metaads.* settings it touches.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/meta-ads-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { MetaGet } from "../../src/lib/meta-ads-core";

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
const acct = (id: string) => ({ account_id: id, name: `Synthetic ${id}`, currency: "USD", timezone_name: "America/Phoenix" });
/** Mocked Graph API: $10/day on campaign "Turf leads" for every day asked; account totals match unless `mismatchDay`. */
function graph(o: { accountId: string; delayMs?: number; mismatchDay?: string; fail?: boolean; errorText?: string }): MetaGet {
  return async (req) => {
    if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
    if (req.path === "me/adaccounts") return { status: 200, body: { data: [acct(A), acct(B)] } };
    if (req.path === `act_${o.accountId}`) return { status: 200, body: acct(o.accountId) };
    if (o.fail) return { status: 400, body: { error: { code: 1, message: o.errorText ?? "synthetic failure" } } };
    const { since, until } = JSON.parse(req.params.time_range);
    const data = [];
    for (let d = since; d <= until; d = addDays(d, 1))
      data.push(req.params.level === "account"
        ? { spend: d === o.mismatchDay ? "99.00" : "10.00", date_start: d, date_stop: d }
        : { campaign_id: "c1", campaign_name: "Turf leads", spend: "10.00", date_start: d, date_stop: d });
    return { status: 200, body: { data } };
  };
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
