// Local-database test for AI Command Center phase 1 (src/lib/command-center/): snapshots skip unchanged numbers,
// rule alerts open and resolve themselves, and nothing is sent. Synthetic rows only (names start "itest_cc_"),
// removed afterwards. Refuses to run against anything but a local database.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/command-center-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
const P = "itest_cc_";
const DAY = 86_400_000;

let db: typeof import("../../src/lib/db").db;
let metrics: typeof import("../../src/lib/command-center/metrics");
let alerts: typeof import("../../src/lib/command-center/alerts");
let customerId = "", invoiceId = "";

before(async () => {
  if (!local) return;
  db = (await import("../../src/lib/db")).db;
  metrics = await import("../../src/lib/command-center/metrics");
  alerts = await import("../../src/lib/command-center/alerts");
  const c = await db.customer.create({ data: { displayName: `${P}Customer` } });
  customerId = c.id;
  const max = await db.invoice.aggregate({ _max: { number: true } });
  const inv = await db.invoice.create({ data: { number: (max._max.number ?? 0) + 900001, status: "sent", customerId, total: 1200, balance: 1200,
    issuedAt: new Date(Date.now() - 70 * DAY), dueAt: new Date(Date.now() - 65 * DAY) } });
  invoiceId = inv.id;
});

after(async () => {
  if (!local) return;
  await db.businessAlert.deleteMany({ where: { subject: `invoice:${invoiceId}` } });
  await db.invoice.deleteMany({ where: { id: invoiceId } });
  await db.customer.deleteMany({ where: { displayName: { startsWith: P } } });
  await db.$disconnect();
});

test("snapshot: same numbers are stored once; a change stores a new one", { skip: !local && "needs a local DATABASE_URL" }, async () => {
  const pushes = await db.pushLog.count().catch(() => 0);
  const a = await metrics.takeSnapshot(null);
  const b = await metrics.takeSnapshot(null);
  assert.equal(b.changed, false, "nothing changed between the two");
  assert.equal(b.id, a.id);
  assert.equal(b.data.cash.owed, a.data.cash.owed);
  await db.invoice.update({ where: { id: invoiceId }, data: { balance: 1000 } });
  const c = await metrics.takeSnapshot(null);
  assert.equal(c.changed, true);
  assert.equal(Math.round((a.data.cash.owed - c.data.cash.owed) * 100) / 100, 200);
  assert.equal(await db.pushLog.count().catch(() => 0), pushes, "no phone alerts sent");
});

test("rules: a 65-day-late invoice opens a critical alert and resolves once paid", { skip: !local && "needs a local DATABASE_URL" }, async () => {
  const notes = await db.notification.count();
  await alerts.runChecks(null);
  const open = await db.businessAlert.findUnique({ where: { rule_subject: { rule: "invoice_past_due", subject: `invoice:${invoiceId}` } } });
  assert.equal(open?.status, "open");
  assert.equal(open?.severity, "critical");
  assert.match(open!.title, /\$1,000 owed/);
  await alerts.runChecks(null);
  assert.equal(await db.businessAlert.count({ where: { subject: `invoice:${invoiceId}` } }), 1, "a second check doesn't duplicate it");
  await db.invoice.update({ where: { id: invoiceId }, data: { balance: 0, paid: 1200, status: "paid" } });
  await alerts.runChecks(null);
  const after = await db.businessAlert.findUnique({ where: { rule_subject: { rule: "invoice_past_due", subject: `invoice:${invoiceId}` } } });
  assert.equal(after?.status, "resolved");
  assert.equal(await db.notification.count(), notes, "no in-app notifications created");
});

test("dismissed alerts stay dismissed while the problem remains", { skip: !local && "needs a local DATABASE_URL" }, async () => {
  await db.invoice.update({ where: { id: invoiceId }, data: { balance: 300, status: "partial" } });
  await alerts.runChecks(null);
  const a = await db.businessAlert.findUniqueOrThrow({ where: { rule_subject: { rule: "invoice_past_due", subject: `invoice:${invoiceId}` } } });
  assert.equal(a.status, "open", "came back after being resolved");
  await db.businessAlert.update({ where: { id: a.id }, data: { status: "dismissed" } });
  await alerts.runChecks(null);
  assert.equal((await db.businessAlert.findUniqueOrThrow({ where: { id: a.id } })).status, "dismissed");
});

test("targets by month: a later month's target is used from that month on, not before", { skip: !local && "needs a local DATABASE_URL" }, async () => {
  const { loadTargets, companyTargetFor } = await import("../../src/lib/command-center/targets");
  const userId = `${P}rep`, key = "revenue_month";
  const mine = async (month: string) => (await loadTargets(month, key)).find((t) => t.userId === userId)?.value ?? null;
  // Far-off months, so real rows in the test database can't collide.
  const before = await companyTargetFor(key, new Date("2098-12-31T12:00:00Z"));
  try {
    await db.companyTarget.create({ data: { key, userId, value: 50_000 } });
    await db.monthTarget.createMany({ data: [{ month: "2099-01", key, userId, value: 80_000 }, { month: "2099-03", key, userId, value: null }, { month: "2099-01", key, userId: "", value: 123_456 }] });
    assert.deepEqual([await mine("2098-12"), await mine("2099-01"), await mine("2099-02"), await mine("2099-03")], [50_000, 80_000, 80_000, null]);
    assert.equal(await companyTargetFor(key, new Date("2099-01-01T06:00:00Z")), before, "still December in Arizona");
    assert.equal(await companyTargetFor(key, new Date("2099-01-01T08:00:00Z")), 123_456);
  } finally {
    await db.monthTarget.deleteMany({ where: { month: { startsWith: "2099-" } } });
    await db.companyTarget.deleteMany({ where: { userId } });
  }
});
