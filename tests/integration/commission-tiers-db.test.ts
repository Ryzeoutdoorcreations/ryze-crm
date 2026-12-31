// Local-database test for tiered commission: months lock, jobs that finish later get the full rate, true-ups are owed once.
// Uses last month as the closed month. Refuses anything but a local DB, and puts back the setting it changes.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/commission-tiers-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { addMonths, monthOf, monthSpan } from "../../src/lib/commission-tiers";

const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "");
const skip = !local && "needs a local DATABASE_URL";
let db: typeof import("../../src/lib/db").db, repRows: typeof import("../../src/lib/payouts").repRows, months: typeof import("../../src/lib/commission-months");
const tag = `tier-test-${Date.now()}`, D = 86_400_000;
const month = addMonths(monthOf(new Date()), -1), start = +monthSpan(month).gte, thisStart = +monthSpan(monthOf(new Date())).gte;
const jobs: Record<string, string> = {}, customers: string[] = [];
let repId = "", oldFrom: unknown, n = 800_000 + Math.floor(Math.random() * 90_000);

async function deal(name: string, o: { soldAt: number; setAt: number; total: number; done?: boolean; appt?: number }) {
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", isLost: false } });
  const c = await db.customer.create({ data: { displayName: `${tag} ${name}` } }); customers.push(c.id);
  const opp = await db.opportunity.create({ data: { title: name, customerId: c.id, stageId: stage.id, ownerId: repId, value: o.total } });
  await db.appointment.create({ data: { type: "sales", status: "ran", startAt: new Date(o.appt ?? o.soldAt - 3_600_000), endAt: new Date(o.soldAt), createdAt: new Date(o.setAt), customerId: c.id, opportunityId: opp.id, assignedToId: repId } });
  const q = await db.quote.create({ data: { number: n++, status: "converted", customerId: c.id, opportunityId: opp.id, total: o.total } });
  await db.contract.create({ data: { number: n++, quoteId: q.id, customerId: c.id, opportunityId: opp.id, title: name, scope: {}, terms: "", total: o.total, status: "signed", signedAt: new Date(o.soldAt), depositInAt: new Date(o.soldAt) } });
  const j = await db.job.create({ data: { number: n++, title: name, customerId: c.id, quoteId: q.id, opportunityId: opp.id, completedAt: o.done ? new Date() : null } });
  await db.invoice.create({ data: { number: n++, customerId: c.id, jobId: j.id, status: "paid", total: o.total, paid: o.total, balance: 0 } });
  jobs[name] = j.id;
}
const row = async (name: string) => (await repRows([jobs[name]]))[0];
const finalize = async (name: string) => { const r = await row(name); return db.payout.create({ data: { kind: "rep", jobId: r.job.id, repId, expected: r.commission, amount: r.commission, details: { ratePct: r.ratePct, contractTotal: r.total, soldMonth: r.soldMonth, monthLocked: !!r.trueUp?.lock } } }); };

before(async () => {
  if (skip) return;
  ({ db } = await import("../../src/lib/db")); ({ repRows } = await import("../../src/lib/payouts")); months = await import("../../src/lib/commission-months");
  oldFrom = (await db.setting.findUnique({ where: { key: "commissions.tiersFrom" } }))?.value;
  await db.setting.upsert({ where: { key: "commissions.tiersFrom" }, update: { value: month }, create: { key: "commissions.tiersFrom", value: month } });
  const role = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
  repId = (await db.user.create({ data: { name: `${tag} Rep`, email: `${tag}@example.test`, passwordHash: "x", roleId: role.id } })).id;
  await db.commissionAddendum.create({ data: { userId: repId, signedOn: new Date(start - 20 * D).toISOString().slice(0, 10) } });
  await deal("fast", { soldAt: start + 5 * D, setAt: start + 2 * D, total: 50_000, done: true });
  await deal("rolled", { soldAt: start + 8 * D, setAt: start + 2 * D, total: 60_000 });
  await deal("old-appt", { soldAt: start + 9 * D, setAt: start - 40 * D, total: 10_000, done: true });
  // the last minute of the month counts in it; this month's sale doesn't
  await deal("next-month", { soldAt: thisStart + 60_000, setAt: start + 2 * D, appt: thisStart - 60_000, total: 20_000, done: true });
  // 3 sales; with "next-month"'s visit there are 4 sits, plus 6 more that didn't sell = 10 → 30%. Cancelled / no-show don't count.
  const c = await db.customer.create({ data: { displayName: `${tag} no sale` } }); customers.push(c.id);
  for (let i = 0; i < 9; i++) await db.appointment.create({ data: { type: "sales", status: i === 7 ? "cancelled" : i === 8 ? "no_show" : "ran", startAt: new Date(start + (i + 1) * D), endAt: new Date(start + (i + 1) * D + 3_600_000), customerId: c.id, assignedToId: i === 6 ? null : repId } });
});
after(async () => {
  if (skip) return;
  const ids = Object.values(jobs), where = { customerId: { in: customers } };
  await db.payout.deleteMany({ where: { jobId: { in: ids } } }); await db.invoice.deleteMany({ where }); await db.job.deleteMany({ where }); await db.contract.deleteMany({ where });
  await db.quote.deleteMany({ where }); await db.appointment.deleteMany({ where }); await db.opportunity.deleteMany({ where }); await db.customer.deleteMany({ where: { id: { in: customers } } });
  if (repId) await db.user.delete({ where: { id: repId } });
  if (oldFrom === undefined) await db.setting.delete({ where: { key: "commissions.tiersFrom" } });
  else await db.setting.update({ where: { key: "commissions.tiersFrom" }, data: { value: oldFrom as string } });
  await db.$disconnect();
});

test("8% while the month is open, then the locked month decides", { skip }, async () => {
  let r = await row("fast");
  assert.deepEqual([r.status, r.ratePct, r.commission, r.trueUp?.state, r.soldMonth], ["ready", 8, 4000, "pending", month]);
  assert.equal((await row("old-appt")).ratePct, 10); // appointment set before they signed: flat rate
  assert.equal((await row("old-appt")).trueUp, null);
  await finalize("fast");

  const locked = (await months.lockFinishedMonths()).filter((l) => l.userId === repId);
  assert.deepEqual(locked, [{ userId: repId, month, ratePct: 11, baseRate: 8 }]);
  assert.equal((await months.lockFinishedMonths()).length, 0); // locking again changes nothing
  const lock = (await months.lockedMonths([repId])).get(`${repId}|${month}`)!;
  assert.deepEqual([lock.sales, lock.sits], [3, 10]);

  r = await row("fast"); // paid at 8% before the month closed
  assert.deepEqual([r.trueUp?.state, r.trueUp?.amount, r.ratePct], ["owed", 1500, 8]);
  r = await row("rolled"); // still being built: the full rate later
  assert.deepEqual([r.status, r.trueUp?.state, r.ratePct, r.commission], ["waiting", "included", 11, 6600]);
  r = await row("next-month"); // sold this month: not touched by last month's ratio
  assert.deepEqual([r.trueUp?.state, r.ratePct], ["pending", 8]);
});

test("a rep who left isn't paid on jobs unfinished by then, and finished ones still show", { skip }, async () => {
  await db.user.update({ where: { id: repId }, data: { active: false } });
  await db.auditLog.create({ data: { userId: repId, entity: "user", entityId: repId, action: "deactivate", createdAt: new Date(Date.now() - 2 * D) } });
  await db.job.update({ where: { id: jobs["old-appt"] }, data: { completedAt: new Date(Date.now() - 3 * D) } }); // finished before they left
  assert.deepEqual([(await row("rolled")).forfeited, (await row("rolled")).commission, (await row("rolled")).status], [true, 0, "waiting"]);
  assert.equal((await row("next-month")).forfeited, true); // finished after they left
  assert.deepEqual([(await row("old-appt")).forfeited, (await row("old-appt")).status], [false, "ready"]);
  assert.equal((await row("fast")).trueUp?.state, "owed");
  await db.auditLog.deleteMany({ where: { entityId: repId } });
  await db.user.update({ where: { id: repId }, data: { active: true } });
});

test("a rolled-over job is paid once at the full rate, and a true-up can only be made once", { skip }, async () => {
  assert.equal(await months.recheckBlock(repId, month), null);
  await db.job.update({ where: { id: jobs.rolled }, data: { completedAt: new Date() } });
  await finalize("rolled");
  const r = await row("rolled");
  assert.deepEqual([r.status, r.trueUp?.state, r.trueUp?.amount], ["finalized", "none", 0]);
  assert.match((await months.recheckBlock(repId, month))!, /already finalized/);

  const up = { kind: "rep_trueup", jobId: jobs.fast, repId, expected: 1500, amount: 1500 };
  await db.payout.create({ data: up });
  await assert.rejects(db.payout.create({ data: up }), (e) => months.isDuplicate(e));
  assert.equal((await row("fast")).trueUp?.state, "finalized");
  const total = await db.payout.aggregate({ where: { repId, jobId: { in: [jobs.fast, jobs.rolled] } }, _sum: { amount: true } });
  assert.equal(Number(total._sum.amount), 12_100); // 11% of 110,000, the addendum's Example C rate
});
