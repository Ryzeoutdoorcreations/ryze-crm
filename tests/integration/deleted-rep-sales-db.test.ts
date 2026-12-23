// Local-database test: a deleted or turned-off rep's sales stay on the leaderboard and in company revenue
// (src/lib/remove-user.ts, leaderboard.ts), and sales that lost their rep before are put back (restore-rep-sales.ts).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/deleted-rep-sales-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `gone-${Date.now()}`;
const H = 3_600_000;
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip) return;
  const customer = { displayName: tag };
  const opps = await db.opportunity.findMany({ where: { customer }, select: { id: true } });
  await db.auditLog.deleteMany({ where: { entityId: { in: opps.map((o) => o.id) } } });
  await db.appointment.deleteMany({ where: { customer } });
  await db.contract.deleteMany({ where: { customer } });
  await db.quote.deleteMany({ where: { customer } });
  await db.opportunity.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.user.deleteMany({ where: { name: { startsWith: tag } } });
  await db.$disconnect();
});

test("a rep who's gone keeps their sales", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { leaderboardFor, companyTotalsFor } = await import("../../src/lib/leaderboard");
  const { removeUser } = await import("../../src/lib/remove-user");
  const { restoreDeletedRepSales } = await import("../../src/lib/restore-rep-sales");
  const role = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
  const rep = (n: string) => db.user.create({ data: { name: `${tag} ${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", roleId: role.id } });
  const [gone, off, idle, here] = [await rep("gone"), await rep("off"), await rep("idle"), await rep("here")];
  const stage = async (key: string) => (await db.pipelineStage.findUniqueOrThrow({ where: { pipeline_key: { pipeline: "SALES", key } } })).id;
  const now = Date.now();
  const span = { gte: new Date(now - 7 * 24 * H), lt: new Date(now) };
  const c = await db.customer.create({ data: { displayName: tag } });
  let n = 950_000 + Math.floor(Math.random() * 40_000);
  const deal = async (ownerId: string, stageKey: string, total: number | null) => {
    const o = await db.opportunity.create({ data: { title: tag, customerId: c.id, stageId: await stage(stageKey), ownerId } });
    if (total) {
      const q = await db.quote.create({ data: { number: n++, status: "converted", customerId: c.id, opportunityId: o.id, total, createdById: ownerId } });
      await db.contract.create({ data: { number: n++, quoteId: q.id, customerId: c.id, opportunityId: o.id, title: tag, scope: {}, terms: "", total, status: "signed", signedAt: new Date(now - 5 * H), depositInAt: new Date(now - 4 * H), createdById: ownerId } });
    }
    return o.id;
  };
  const appt = (assignedToId: string, startAt: Date) => db.appointment.create({ data: { type: "sales", status: "confirmed", customerId: c.id, assignedToId, startAt, endAt: new Date(+startAt + H) } });
  const before = await companyTotalsFor(span);
  const won = await deal(gone.id, "closed_won", 10_000);
  const waiting = await deal(gone.id, "schedule_install", 7_000); // deposit in, install day not picked yet
  const open = await deal(gone.id, "appt_ran", null);
  await deal(off.id, "closed_won", 3_000);
  const past = await appt(gone.id, new Date(now - 6 * H)), next = await appt(gone.id, new Date(now + 24 * H));

  await removeUser(gone.id);
  await removeUser(idle.id);
  await db.user.update({ where: { id: off.id }, data: { active: false } });

  const owner = async (id: string) => (await db.opportunity.findUniqueOrThrow({ where: { id } })).ownerId;
  assert.deepEqual([await owner(won), await owner(waiting), await owner(open)], [gone.id, gone.id, null]);
  const who = async (id: string) => (await db.appointment.findUniqueOrThrow({ where: { id } })).assignedToId;
  assert.deepEqual([await who(past.id), await who(next.id)], [gone.id, null]);

  const board = async (s: { gte?: Date; lt: Date }) => (await leaderboardFor(s)).filter((r) => r.name.startsWith(tag)).map((r) => [r.name.slice(tag.length + 1), r.sits, r.sales, r.revenue, r.former]);
  assert.deepEqual(await board(span), [["gone", 1, 2, 17_000, true], ["off", 0, 1, 3_000, true], ["here", 0, 0, 0, false]]);
  assert.equal((await companyTotalsFor(span)).revenue - before.revenue, 20_000);
  // A period they did nothing in: only the current rep has a row.
  assert.deepEqual(await board({ gte: new Date(now - 60 * 24 * H), lt: new Date(now - 30 * 24 * H) }), [["here", 0, 0, 0, false]]);

  // Before this fix the signed deal lost its rep: it's put back. A current rep's ownerless deal is left alone.
  const other = await deal(here.id, "schedule_install", 1_000);
  await db.opportunity.updateMany({ where: { id: { in: [waiting, other] } }, data: { ownerId: null } });
  const changed = (await restoreDeletedRepSales(db)).filter((x) => [waiting, other].includes(x.dealId));
  assert.deepEqual(changed, [{ dealId: waiting, repId: gone.id }]);
  assert.deepEqual([await owner(waiting), await owner(other)], [gone.id, null]);
});
