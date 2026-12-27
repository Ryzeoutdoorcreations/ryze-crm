// Local-database test: a no-sale debrief sends the draft quote, or logs why it was held (src/lib/quote-send.ts, David 2026-12-27).
// Texting and email are answered by a fake fetch, so nothing leaves the computer.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/debrief-quote-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
Object.assign(process.env, { RESEND_API_KEY: "test", EMAIL_FROM: "Ryze <sales@example.test>", GHL_TOKEN: "test", GHL_LOCATION_ID: "test" });
const sent: string[] = [];
let down = false;
globalThis.fetch = (async (u: string | URL) => {
  const to = String(u);
  sent.push(to);
  return down ? new Response(JSON.stringify({ message: "down" }), { status: 500 })
    : new Response(JSON.stringify({ id: "x", contact: { id: "c1" }, contacts: [], messageId: "m1", conversationId: "v1" }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const tag = `debrief-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;
let n = 800_000 + Math.floor(Math.random() * 90_000);
let userId = "";

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: { startsWith: tag } };
  await db.textMessage.deleteMany({ where: { customer } });
  await db.activity.deleteMany({ where: { customer } });
  await db.quote.deleteMany({ where: { customer } });
  await db.appointment.deleteMany({ where: { customer } });
  await db.opportunity.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  if (userId) { await db.auditLog.deleteMany({ where: { userId } }); await db.user.delete({ where: { id: userId } }); }
  await db.$disconnect();
});

const setup = async (c: object = {}, q: object = {}, linked = true) => {
  ({ db } = await import("../../src/lib/db"));
  const { salesStage } = await import("../../src/lib/sales-flow");
  if (!userId) userId = (await db.user.create({ data: { name: "Riley Rep", email: `${tag}@example.test`, passwordHash: "x", roleId: (await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } })).id } })).id;
  const cust = await db.customer.create({ data: { displayName: `${tag} Pat`, firstName: "Pat", phone: "4805550123", email: "pat@example.test", ...c } });
  const o = await db.opportunity.create({ data: { title: tag, customerId: cust.id, stageId: (await salesStage("appt_ran")).id } });
  const a = await db.appointment.create({ data: { type: "sales", status: "ran", customerId: cust.id, opportunityId: o.id, startAt: new Date(Date.now() - 7_200_000), endAt: new Date(Date.now() - 3_600_000) } });
  const quote = await db.quote.create({ data: { number: n++, status: "draft", customerId: cust.id, opportunityId: linked ? o.id : null, total: 8_400,
    options: { create: { name: "Option A", order: 0, lineItems: { create: { name: "Turf", quantity: 1, unitPrice: 8_400 } } } }, ...q } });
  return { appt: a.id, opp: o.id, quote: quote.id, cust: cust.id };
};
const stage = async (id: string) => (await db.opportunity.findUniqueOrThrow({ where: { id }, include: { stage: true } })).stage.key;
const quoteOf = (id: string) => db.quote.findUniqueOrThrow({ where: { id } });
const rep = () => ({ id: userId, name: "Riley Rep" });

test("sending texts and emails it, marks it sent and moves the deal, even when the quote had no deal picked", { skip }, async () => {
  const d = await setup({}, {}, false);
  const { debriefQuotes, checkDebriefQuote, finishDebriefQuote } = await import("../../src/lib/quote-send");
  const [q] = await debriefQuotes(d.appt);
  assert.deepEqual([q.id, q.total, q.by, q.block], [d.quote, 8_400, "text and email", null]);
  assert.match((await checkDebriefQuote(d.appt, null))!, /draft quote/);
  assert.equal(await checkDebriefQuote(d.appt, { quoteId: d.quote, send: true }), null);
  sent.length = 0;
  const r = await finishDebriefQuote(d.appt, { quoteId: d.quote, send: true }, rep());
  assert.ok(r.ok, r.message);
  assert.ok(sent.some((u) => u.includes("resend.com")) && sent.some((u) => u.includes("leadconnector")));
  const after = await quoteOf(d.quote);
  assert.deepEqual([after.status, after.opportunityId, !!after.sentAt, !!after.expiresAt, !!after.publicToken], ["sent", d.opp, true, true, true]);
  assert.equal(await stage(d.opp), "quote_presented");
  assert.deepEqual(await debriefQuotes(d.appt), [], "nothing left to ask");
});

test("holding needs a reason, logs it and sends nothing", { skip }, async () => {
  const d = await setup();
  const { checkDebriefQuote, finishDebriefQuote } = await import("../../src/lib/quote-send");
  assert.match((await checkDebriefQuote(d.appt, { quoteId: d.quote, send: false, reason: " " }))!, /Say why/);
  sent.length = 0;
  await finishDebriefQuote(d.appt, { quoteId: d.quote, send: false, reason: "Waiting on paver price" }, rep());
  assert.deepEqual([sent.length, (await quoteOf(d.quote)).status, await stage(d.opp)], [0, "draft", "appt_ran"]);
  assert.equal(await db.activity.count({ where: { customerId: d.cust, body: { contains: "Waiting on paver price" } } }), 1);
});

test("a quote that isn't ready can only be held", { skip }, async () => {
  const { checkDebriefQuote } = await import("../../src/lib/quote-send");
  for (const [c, q, why] of [[{}, { total: 0 }, /no price/], [{}, { discountStatus: "pending" }, /manager approval/], [{ phone: null, email: null }, {}, /no phone number or email/]] as const) {
    const d = await setup(c, q);
    assert.match((await checkDebriefQuote(d.appt, { quoteId: d.quote, send: true }))!, why);
    assert.equal(await checkDebriefQuote(d.appt, { quoteId: d.quote, send: false, reason: "fixing it" }), null);
  }
});

test("STOP customers only get the email; practice customers and already sent deals aren't asked", { skip }, async () => {
  const { debriefQuotes } = await import("../../src/lib/quote-send");
  assert.equal((await debriefQuotes((await setup({ textOptOut: true })).appt))[0].by, "email");
  assert.deepEqual(await debriefQuotes((await setup({ isTest: true })).appt), []);
  const d = await setup();
  await db.quote.create({ data: { number: n++, status: "viewed", customerId: d.cust, opportunityId: d.opp, total: 9_000 } });
  assert.deepEqual(await debriefQuotes(d.appt), []);
});

test("if the text and email both fail the quote stays a draft and the rep is told", { skip }, async () => {
  const d = await setup();
  const { finishDebriefQuote } = await import("../../src/lib/quote-send");
  down = true;
  const r = await finishDebriefQuote(d.appt, { quoteId: d.quote, send: true }, rep());
  down = false;
  assert.equal(r.ok, false);
  assert.deepEqual([(await quoteOf(d.quote)).status, await stage(d.opp)], ["draft", "appt_ran"]);
});
