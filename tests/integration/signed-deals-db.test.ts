// Local-database test (David 2026-12-27): a signed deal leaves Rehash for Deposit Pending, and the deposit closes it as won
// with its project in production (src/lib/contracts.ts placeSignedDeal / settleSignedDeals / advanceIfReady).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/signed-deals-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `signed-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;
let n = 900_000 + Math.floor(Math.random() * 40_000);

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: tag };
  await db.payment.deleteMany({ where: { invoice: { customer } } });
  await db.invoice.deleteMany({ where: { customer } });
  await db.activity.deleteMany({ where: { customer } });
  await db.job.deleteMany({ where: { customer } });
  await db.contract.deleteMany({ where: { customer } });
  await db.quote.deleteMany({ where: { customer } });
  await db.opportunity.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.$disconnect();
});

const deal = async (stage: string, contract: object) => {
  ({ db } = await import("../../src/lib/db"));
  const { salesStage } = await import("../../src/lib/sales-flow");
  const c = await db.customer.create({ data: { displayName: tag } });
  const o = await db.opportunity.create({ data: { title: tag, customerId: c.id, stageId: (await salesStage(stage)).id } });
  const q = await db.quote.create({ data: { number: n++, status: "approved", approvedAt: new Date(), customerId: c.id, opportunityId: o.id, total: 10_000 } });
  const k = await db.contract.create({ data: { number: n++, quoteId: q.id, customerId: c.id, opportunityId: o.id, title: tag, scope: {}, terms: "", total: 10_000,
    depositAmount: 5_000, paymentMethod: "cash", publicToken: `${tag}-${n}`, status: "signed", signedAt: new Date(), ...contract } });
  return { opp: o.id, contract: k.id, token: k.publicToken! };
};
const at = async (id: string) => (await db.opportunity.findUniqueOrThrow({ where: { id }, include: { stage: true } })).stage.key;
const project = (id: string) => db.job.findUnique({ where: { opportunityId: id }, include: { stage: true } });
const pay = { amount: 5_000, method: "check", receivedAt: new Date() };

test("signed while in Rehash: Deposit Pending, then the deposit wins it and starts the project", { skip }, async () => {
  const d = await deal("rehash", { status: "sent", signedAt: null });
  const { signContract, recordDeposit, choosePaymentMethod } = await import("../../src/lib/contracts");
  await signContract(d.token, { name: "Pat", signature: "data:image/png;base64,AAAA", ip: null, agent: null });
  assert.equal(await at(d.opp), "deposit_pending");
  assert.equal(await project(d.opp), null);
  await choosePaymentMethod(d.contract, "financing");
  assert.equal(await at(d.opp), "financing_pending", "picking financing waits on the lender");
  await choosePaymentMethod(d.contract, "cash");
  assert.equal(await at(d.opp), "deposit_pending");
  await recordDeposit(d.contract, { ...pay, amount: 1_000 }, null);
  assert.equal(await at(d.opp), "deposit_pending", "part of the deposit isn't the deposit");
  await recordDeposit(d.contract, { ...pay, amount: 4_000 }, null);
  assert.equal(await at(d.opp), "closed_won");
  const job = await project(d.opp);
  assert.equal(job?.stage?.key, "newly_sold");
  assert.equal((await db.invoice.findFirstOrThrow({ where: { contractId: d.contract } })).jobId, job!.id);
});

test("financing: the deposit alone doesn't close it, the lender's approval does", { skip }, async () => {
  const d = await deal("financing_pending", { paymentMethod: "financing", depositAmount: 1_000, paymentChosenAt: new Date() });
  const { recordDeposit, markFinancingApproved } = await import("../../src/lib/contracts");
  await recordDeposit(d.contract, { ...pay, amount: 1_000 }, null);
  assert.equal(await at(d.opp), "financing_pending");
  await markFinancingApproved(d.contract, null);
  assert.equal(await at(d.opp), "closed_won");
  assert.ok(await project(d.opp));
});

test("the same payment reported twice at once makes one project", { skip }, async () => {
  const d = await deal("deposit_pending", { paymentChosenAt: new Date(), depositWaiver: "approved" });
  const { advanceIfReady } = await import("../../src/lib/contracts");
  await Promise.all([advanceIfReady(d.contract, null), advanceIfReady(d.contract, null)]);
  assert.equal(await at(d.opp), "closed_won");
  assert.equal(await db.job.count({ where: { opportunityId: d.opp } }), 1);
});

test("deals signed before this rule are moved by the hourly run; unsigned and voided ones stay", { skip }, async () => {
  const owes = await deal("rehash", {});
  const paid = await deal("schedule_install", { paymentChosenAt: new Date(), depositWaiver: "approved" });
  const paidRehash = await deal("rehash", { paymentChosenAt: new Date(), depositWaiver: "approved" });
  const unsigned = await deal("rehash", { status: "sent", signedAt: null });
  const voided = await deal("rehash", { status: "void" });
  const { settleSignedDeals } = await import("../../src/lib/contracts");
  assert.ok((await settleSignedDeals()) >= 3);
  assert.deepEqual(await Promise.all([owes, paid, paidRehash, unsigned, voided].map((d) => at(d.opp))), ["deposit_pending", "closed_won", "closed_won", "rehash", "rehash"]);
  assert.ok(await project(paid.opp));
});
