// Local-database test: changing a service visit's date and times (src/lib/visits.ts editServiceVisit, David 2026-12-28).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/service-visit-edit-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `visit-edit-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: tag };
  await db.jobCustomerUpdate.deleteMany({ where: { job: { customer } } });
  await db.activity.deleteMany({ where: { customer } });
  await db.visit.deleteMany({ where: { job: { customer } } });
  await db.serviceCall.deleteMany({ where: { customer } });
  await db.job.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.auditLog.deleteMany({ where: { user: { email: `${tag}@example.test` } } });
  await db.user.deleteMany({ where: { email: `${tag}@example.test` } });
  await db.$disconnect();
});

test("edit a service visit's day and times", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { createJobNumbered, productionStage } = await import("../../src/lib/sales-flow");
  const { scheduleVisit, editServiceVisit, completeVisit } = await import("../../src/lib/visits");
  const { pendingUpdates } = await import("../../src/lib/customer-updates");
  const { nextServiceNumber } = await import("../../src/lib/warranty");
  const user = await db.user.create({ data: { name: "Pat PM", email: `${tag}@example.test`, passwordHash: "x", roleId: (await db.role.findFirstOrThrow()).id } });
  const customer = await db.customer.create({ data: { displayName: tag } });
  const job = await createJobNumbered({ title: "Service", customerId: customer.id, stageId: (await productionStage("repairs")).id, contractValue: 0 });
  await db.serviceCall.create({ data: { number: await nextServiceNumber(), customerId: customer.id, jobId: job.id, issue: "Seam", coverage: "check" } });
  const v = await scheduleVisit({ jobId: job.id, day: "2099-03-10", time: "08:00", days: 1, endTime: "10:00", crewIds: [] }, user.id);
  const told = async () => { const p = await pendingUpdates(job.id);
    for (const x of p) await db.jobCustomerUpdate.create({ data: { jobId: job.id, kind: x.kind, ref: x.ref, body: x.body, channels: "text" } });
    return p.map((x) => x.body); };
  assert.match((await told())[0], /March 10 at 8:00 AM/);

  // New day and times; the job's own dates follow, even when they get later.
  const r = await editServiceVisit(v.id, { day: "2099-03-12", time: "13:30", endTime: "15:00" }, user.id);
  assert.equal(r.changed, true);
  assert.equal(r.visit.startAt!.toISOString(), "2099-03-12T20:30:00.000Z");
  assert.equal(r.visit.endAt!.toISOString(), "2099-03-12T22:00:00.000Z");
  const j = await db.job.findUniqueOrThrow({ where: { id: job.id } });
  assert.deepEqual([j.startAt, j.endAt], [r.visit.startAt, r.visit.endAt]);
  assert.match((await told())[0], /March 12 at 1:30 PM/);

  // Only the done by time: nothing new for the customer. Same values: nothing at all.
  await editServiceVisit(v.id, { day: "2099-03-12", time: "13:30", endTime: "16:00" }, user.id);
  assert.deepEqual(await told(), []);
  assert.equal((await editServiceVisit(v.id, { day: "2099-03-12", time: "13:30", endTime: "16:00" }, user.id)).changed, false);

  // Back to the first time: the customer was last told the 12th, so they hear about it again.
  await editServiceVisit(v.id, { day: "2099-03-10", time: "08:00", endTime: "10:00" }, user.id);
  assert.match((await told())[0], /March 10 at 8:00 AM/);

  await assert.rejects(editServiceVisit(v.id, { day: "2099-03-10", time: "11:00", endTime: "10:00" }, user.id), /after the arrive time/);
  await assert.rejects(editServiceVisit(v.id, { day: "", time: "08:00", endTime: "10:00" }, user.id), /Pick the day/);
  await completeVisit(v.id, true, user.id);
  await assert.rejects(editServiceVisit(v.id, { day: "2099-03-11", time: "08:00", endTime: "10:00" }, user.id), /Reopen/);
  assert.equal(await db.activity.count({ where: { jobId: job.id, type: "visit_moved" } }), 3);
});
