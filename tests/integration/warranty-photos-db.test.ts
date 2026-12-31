// Local-database test: photos a customer adds to their own service request (src/lib/warranty-photos.ts, David 2026-12-31).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/warranty-photos-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `warranty-photos-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: { startsWith: tag } };
  const ids = (await db.customer.findMany({ where: customer, select: { id: true } })).map((c) => c.id);
  await db.notification.deleteMany({ where: { user: { email: `${tag}@example.test` } } });
  await db.activity.deleteMany({ where: { customer } });
  await db.jobPhoto.deleteMany({ where: { customer } });
  await db.serviceCall.deleteMany({ where: { customer } });
  await db.job.deleteMany({ where: { customer } });
  await db.auditLog.deleteMany({ where: { entityId: { in: ids } } });
  await db.customer.deleteMany({ where: customer });
  await db.user.deleteMany({ where: { email: `${tag}@example.test` } });
  await db.$disconnect();
});

test("customer photos on a service request", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { createJobNumbered, productionStage } = await import("../../src/lib/sales-flow");
  const { nextServiceNumber } = await import("../../src/lib/warranty");
  const { addRequestPhoto, requestPhotosAdded, CLIENT_PHOTOS } = await import("../../src/lib/warranty-photos");
  const { MAX_REQUEST_PHOTOS } = await import("../../src/lib/warranty-photo-limits");
  const pm = await db.user.create({ data: { name: "Pat PM", email: `${tag}@example.test`, passwordHash: "x", roleId: (await db.role.findFirstOrThrow({ where: { key: "production_manager" } })).id } });
  const [mine, other] = await Promise.all(["a", "b"].map((x) => db.customer.create({ data: { displayName: `${tag}-${x}` } })));
  const job = await createJobNumbered({ title: "Service", customerId: mine.id, stageId: (await productionStage("repairs")).id, contractValue: 0, projectManagerId: pm.id });
  const call = await db.serviceCall.create({ data: { number: await nextServiceNumber(), customerId: mine.id, jobId: job.id, issue: "Sunk pavers", coverage: "check", reportedVia: "portal" } });
  const jpg = { bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), thumb: null, takenAt: null };

  // Only the customer whose request it is, and only real JPEGs (an SVG or HTML file must never be stored and shown to staff).
  await assert.rejects(addRequestPhoto(other.id, call.id, jpg), /couldn't find/);
  await assert.rejects(addRequestPhoto(mine.id, call.id, { ...jpg, bytes: Buffer.from("<svg onload=alert(1)>") }), /isn't a photo/);
  await assert.rejects(addRequestPhoto(mine.id, call.id, { ...jpg, bytes: Buffer.concat([jpg.bytes, Buffer.alloc(4_000_000)]) }), /too big/);

  const id = await addRequestPhoto(mine.id, call.id, jpg);
  const row = await db.jobPhoto.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([row.customerId, row.jobId, row.phase, row.takenById, row.shared, row.mime], [mine.id, job.id, "issue", null, false, "image/jpeg"]);

  // First photos: a note, no second alert. Same call again: nothing. Added later: a note and an alert.
  const alerts = () => db.notification.count({ where: { userId: pm.id } });
  assert.equal(await requestPhotosAdded(mine.id, call.id, false), 1);
  assert.equal(await requestPhotosAdded(mine.id, call.id, true), 0);
  assert.equal(await alerts(), 0);
  await addRequestPhoto(mine.id, call.id, jpg); await addRequestPhoto(mine.id, call.id, jpg);
  assert.equal(await requestPhotosAdded(other.id, call.id, true), 0);
  assert.equal(await requestPhotosAdded(mine.id, call.id, true), 2);
  assert.equal(await alerts(), 1);

  // A team member's own Issue photo isn't one of the customer's.
  await db.jobPhoto.create({ data: { customerId: mine.id, jobId: job.id, phase: "issue", mime: "image/jpeg", takenById: pm.id } });
  assert.equal(await db.jobPhoto.count({ where: { ...CLIENT_PHOTOS, jobId: job.id } }), 3);

  for (let i = 3; i < MAX_REQUEST_PHOTOS; i++) await addRequestPhoto(mine.id, call.id, jpg);
  await assert.rejects(addRequestPhoto(mine.id, call.id, jpg), /up to 10 photos/);
  await db.serviceCall.update({ where: { id: call.id }, data: { status: "done" } });
  await assert.rejects(addRequestPhoto(mine.id, call.id, jpg), /closed/);
});
