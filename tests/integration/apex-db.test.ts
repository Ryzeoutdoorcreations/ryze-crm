// Local-database test for the Apex scorecard inputs, weekly freeze and the Carter shadow board (src/lib/apex, src/lib/carter).
// Builds a small synthetic sales team, checks the numbers, then deletes everything it made. Refuses anything but a local DB.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/apex-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
const skip = !local && "needs a local DATABASE_URL";

let db: typeof import("../../src/lib/db").db;
const tag = `apex-test-${Date.now()}`;
const H = 3_600_000, D = 24 * H;
const now = new Date();
const made = { users: [] as string[], customers: [] as string[] };
let repId = "";

before(async () => {
  if (skip) return;
  ({ db } = await import("../../src/lib/db"));
  const role = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
  const rep = await db.user.create({ data: { name: `${tag} Rep`, email: `${tag}@example.test`, passwordHash: "x", roleId: role.id } });
  repId = rep.id; made.users.push(rep.id);
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", isWon: false, isLost: false }, orderBy: { order: "asc" } });
  let n = 900_000 + Math.floor(Math.random() * 50_000);
  // 12 appointments in the last 30 days: 4 signed after the appointment, 2 cancelled (one rescheduled to a later one), 1 no-show.
  for (let i = 0; i < 12; i++) {
    const c = await db.customer.create({ data: { displayName: `${tag} Customer ${i}` } });
    made.customers.push(c.id);
    const o = await db.opportunity.create({ data: { title: "Backyard", customerId: c.id, stageId: stage.id, ownerId: rep.id, value: 25_000 } });
    const start = new Date(now.getTime() - (i + 4) * D);
    const status = i === 9 || i === 10 ? "cancelled" : i === 11 ? "no_show" : "ran";
    await db.appointment.create({ data: { type: "sales", status, startAt: start, endAt: new Date(start.getTime() + 2 * H), customerId: c.id, opportunityId: o.id, assignedToId: rep.id,
      startedAt: status === "ran" ? new Date(start.getTime() + (i === 1 ? 20 : 2) * 60_000) : null } });
    if (i === 10) await db.appointment.create({ data: { type: "sales", status: "ran", startAt: new Date(start.getTime() + 2 * D), endAt: new Date(start.getTime() + 2 * D + 2 * H), customerId: c.id, opportunityId: o.id, assignedToId: rep.id } });
    if (i < 4) {
      const q = await db.quote.create({ data: { number: n++, status: "converted", customerId: c.id, opportunityId: o.id, total: 18_000 + i * 1000, discount: i === 0 ? 1000 : 0, discountApprovedById: i === 0 ? rep.id : null } });
      await db.contract.create({ data: { number: n++, quoteId: q.id, customerId: c.id, opportunityId: o.id, title: "Contract", scope: {}, terms: "", total: 18_000 + i * 1000, status: "signed", signedAt: new Date(start.getTime() + 90 * 60_000),
        // #3 is signed but its deposit hasn't come in: not a sale yet (David 2026-12-20), and Carter treats it as protected
        ...(i === 3 ? { depositAmount: 2000 } : { depositInAt: new Date(start.getTime() + 100 * 60_000) }) } });
    }
  }
});

after(async () => {
  if (skip) return;
  await db.apexSnapshot.deleteMany({ where: { repId: { in: made.users } } });
  await db.contract.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.quote.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.appointment.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.opportunity.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.customer.deleteMany({ where: { id: { in: made.customers } } });
  await db.user.deleteMany({ where: { id: { in: made.users } } });
  await db.$disconnect();
});

test("scorecard inputs: close rate counts cancellations once per reschedule chain", { skip }, async () => {
  const { liveScorecards } = await import("../../src/lib/apex/snapshot");
  const card = (await liveScorecards(now)).find((c) => c.id === repId)!;
  assert.ok(card, "rep is on the scorecard");
  // 13 appointment rows, but the cancelled one with a later appointment collapses → 12 scheduled; 10 sits.
  // 4 signed, but #3's deposit isn't in, so 3 sales (a sale counts when the deposit comes in).
  assert.equal(card.inputs.scheduled, 12);
  assert.equal(card.inputs.won, 3);
  assert.equal(card.inputs.sits, 10);
  assert.equal(card.inputs.sales, 3);
  assert.equal(card.inputs.revenue, 18_000 + 19_000 + 20_000);
  assert.equal(card.card.provisional, true, "3 sales < 7");
  assert.equal(card.discount.repDiscounted, 1);
  assert.equal(card.inputs.punctuality.required, 10);
  assert.equal(card.inputs.punctuality.done, 8, "one 20 min late, one never started");
});

test("weekly freeze stores once and never overwrites", { skip }, async () => {
  const { freezeWeek, lastSnapshotTime } = await import("../../src/lib/apex/snapshot");
  const week = lastSnapshotTime(now);
  await db.apexSnapshot.deleteMany({ where: { weekEnding: week } });
  const a = await freezeWeek(week, null);
  assert.ok(a.created >= 1);
  const b = await freezeWeek(week, null);
  assert.equal(b.already, true);
  assert.equal(await db.apexSnapshot.count({ where: { weekEnding: week, repId } }), 1);
  await db.apexSnapshot.deleteMany({ where: { weekEnding: week } });
});

test("Carter shadow: unsold appointments past 72 hours would transfer, signed ones are sold; nothing is changed", { skip }, async () => {
  const before = await db.opportunity.findMany({ where: { customerId: { in: made.customers } }, select: { id: true, ownerId: true, stageId: true } });
  const { carterShadow } = await import("../../src/lib/carter/shadow");
  const { rows } = await carterShadow(now);
  const mine = rows.filter((r) => made.customers.includes(r.customerId));
  assert.equal(mine.filter((r) => r.cycle.state === "sold").length, 3);
  assert.equal(mine.filter((r) => r.cycle.state === "protected").length, 1, "signed, deposit not in = protected, not sold");
  assert.ok(mine.filter((r) => r.cycle.state === "would_transfer").length >= 5);
  assert.ok(mine.filter((r) => r.cycle.state !== "sold").filter((r) => r.cycle.state !== "protected").every((r) => r.cycle.highValue), "$25K unsold deals are high value");
  const afterRows = await db.opportunity.findMany({ where: { customerId: { in: made.customers } }, select: { id: true, ownerId: true, stageId: true } });
  assert.deepEqual(afterRows.sort((a, b) => a.id.localeCompare(b.id)), before.sort((a, b) => a.id.localeCompare(b.id)), "shadow mode changes nothing");
});

test("briefing builds with the scorecard and Carter summary", { skip }, async () => {
  const { buildBriefing } = await import("../../src/lib/apex/briefing");
  const b = await buildBriefing(now);
  assert.ok(b.cards.some((c) => c.id === repId));
  assert.ok(b.carter.wouldTransfer >= 5);
  assert.equal(typeof b.month.revenue, "number");
});
