// Local-database tests for the 72-hour Rehash automation (src/lib/automations.ts dealsMatching/dealsHeld) and for deals
// leaving Rehash once the customer says yes (src/lib/sales-flow.ts advanceDeal).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/rehash-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `rehash-${Date.now()}`;
const H = 3_600_000;
let db: typeof import("../../src/lib/db").db;
const customers: string[] = [], deals: string[] = [];
let userId = "";

after(async () => {
  if (skip) return;
  await db.auditLog.deleteMany({ where: { entity: "opportunity", entityId: { in: deals } } });
  await db.activity.deleteMany({ where: { customerId: { in: customers } } });
  await db.opportunity.deleteMany({ where: { customerId: { in: customers } } });
  await db.customer.deleteMany({ where: { id: { in: customers } } });
  if (userId) await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
});

test("quote sent 73 h ago: system notes and the customer opening the quote don't hold it; a rep's call does", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { dealsMatching, dealsHeld } = await import("../../src/lib/automations");
  const role = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
  userId = (await db.user.create({ data: { name: `${tag} Rep`, email: `${tag}@example.test`, passwordHash: "x", roleId: role.id } })).id;
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", key: "quote_presented" } });
  const make = async (i: number, acts: { type: string; userId?: string | null; hoursAgo: number }[]) => {
    const c = await db.customer.create({ data: { displayName: `${tag} ${i}` } });
    customers.push(c.id);
    const o = await db.opportunity.create({ data: { title: "Yard", customerId: c.id, stageId: stage.id, stageEnteredAt: new Date(Date.now() - 73 * H) } });
    for (const a of [{ type: "quote_sent", userId, hoursAgo: 73 }, ...acts])
      await db.activity.create({ data: { type: a.type, body: a.type, customerId: c.id, opportunityId: o.id, userId: a.userId ?? null, occurredAt: new Date(Date.now() - a.hoursAgo * H) } });
    return o.id;
  };
  const quiet = await make(0, []);
  const systemOnly = await make(1, [{ type: "quote_viewed", hoursAgo: 10 }, { type: "note", hoursAgo: 5 }, { type: "recording", hoursAgo: 2 }]);
  const repCalled = await make(2, [{ type: "call", userId, hoursAgo: 3 }]);
  const rule = { fromStageId: stage.id, hours: 72 };
  const due = new Set((await dealsMatching(rule, 1000)).map((d) => d.id));
  assert.ok(due.has(quiet));
  assert.ok(due.has(systemOnly), "system/customer-open activity doesn't reset the clock");
  assert.ok(!due.has(repCalled), "a rep's call does");
  const held = await dealsHeld(rule, 1000);
  assert.ok(held.some((d) => d.id === repCalled && d.activities[0]?.type === "call"));
});

test("a Rehash deal moves on when the customer approves, signs or pays, and isn't pulled back by an older step", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { advanceDeal, salesStage } = await import("../../src/lib/sales-flow");
  const c = await db.customer.create({ data: { displayName: `${tag} signs` } });
  customers.push(c.id);
  const o = await db.opportunity.create({ data: { title: "Yard", customerId: c.id, stageId: (await salesStage("rehash")).id } });
  deals.push(o.id);
  const at = async () => (await db.opportunity.findUniqueOrThrow({ where: { id: o.id }, include: { stage: true } })).stage.key;
  for (const early of ["appt_ran", "quote_presented", "follow_up"]) {
    await advanceDeal(o.id, early, "test");
    assert.equal(await at(), "rehash", `${early} leaves it in Rehash`);
  }
  for (const key of ["contract_pending", "financing_pending", "deposit_pending", "schedule_install"]) {
    await db.opportunity.update({ where: { id: o.id }, data: { stageId: (await salesStage("rehash")).id } });
    await advanceDeal(o.id, key, "test");
    assert.equal(await at(), key);
  }
  await advanceDeal(o.id, "contract_pending", "test");
  assert.equal(await at(), "schedule_install", "still never pulled backwards");
});
