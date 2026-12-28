// Local-database test (David 2026-12-28): the MOD pop-up keeps asking about a signed deal until the rep answers, however
// long ago it was signed, but not about sales signed before MOD_ASK_FROM (src/lib/mod-call.ts).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/mod-call-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `mod-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;
let n = 950_000 + Math.floor(Math.random() * 40_000);

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: tag };
  await db.activity.deleteMany({ where: { customer } });
  await db.contract.deleteMany({ where: { customer } });
  await db.quote.deleteMany({ where: { customer } });
  await db.opportunity.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.user.deleteMany({ where: { name: tag } });
  await db.$disconnect();
});

test("asks until it's answered, with who took the call", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { salesStage } = await import("../../src/lib/sales-flow");
  const { modCallsDue, saveModCall, MOD_ASK_FROM } = await import("../../src/lib/mod-call");
  const person = async (key: string) => db.user.create({ data: { name: tag, email: `${tag}-${key}@example.com`, passwordHash: "x", role: { connect: { key } } } });
  const rep = await person("sales_rep"), manager = await person("sales_manager");
  const stageId = (await salesStage("deposit_pending")).id;
  const deal = async (signedAt: Date) => {
    const c = await db.customer.create({ data: { displayName: tag } });
    const o = await db.opportunity.create({ data: { title: tag, customerId: c.id, stageId, ownerId: rep.id } });
    const q = await db.quote.create({ data: { number: n++, status: "approved", customerId: c.id, opportunityId: o.id, total: 10_000 } });
    await db.contract.create({ data: { number: n++, quoteId: q.id, customerId: c.id, opportunityId: o.id, title: tag, scope: {}, terms: "", total: 10_000,
      depositAmount: 5_000, paymentMethod: "cash", publicToken: `${tag}-${n}`, status: "signed", signedAt } });
    return o.id;
  };
  const day = 86_400_000;
  const signed = await deal(new Date(MOD_ASK_FROM.getTime() + day));
  await deal(new Date(MOD_ASK_FROM.getTime() - day)); // before the rule: never asked
  const later = new Date(MOD_ASK_FROM.getTime() + 60 * day);
  const due = async () => (await modCallsDue(rep.id, later)).map((x) => x.opportunityId);

  assert.deepEqual(await due(), [signed], "still asked two months on");
  await assert.rejects(saveModCall(signed, true, null, rep.id), /Who took the MOD call/);
  assert.deepEqual(await due(), [signed], "yes without who doesn't count");
  await saveModCall(signed, true, manager.id, rep.id);
  assert.deepEqual(await due(), []);
});
