// Local-database test: Carter takes deals past 72 hours, texts and answers on his own, and stops when he must
// (src/lib/carter/live.ts, David 2026-12-27). Claude, texting and push are answered by a fake fetch, so nothing leaves the computer.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/carter-live-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { inContactWindow } from "../../src/lib/carter/cycle";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
Object.assign(process.env, { ANTHROPIC_API_KEY: "test", GHL_TOKEN: "test", GHL_LOCATION_ID: "test" });
const H = 3_600_000, DAY = 24 * H;
let says = "Still picturing turf for the kids?";
const texted: string[] = [];
let asked: { model: string; system: string } | null = null;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const to = String(u instanceof Request ? u.url : u);
  const json = (b: object) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
  if (/anthropic/.test(to)) { asked = JSON.parse(String(init?.body)); return json({ id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: says }], stop_reason: "end_turn", usage: { input_tokens: 500, output_tokens: 40 } }); }
  if (/conversations\/messages/.test(to) && init?.method === "POST") texted.push(String(JSON.parse(String(init.body)).message));
  return json({ id: "x", contact: { id: `c${Math.random()}` }, contacts: [], messageId: `m${Math.random()}`, conversationId: "v1" });
}) as typeof fetch;

const tag = `carter-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;
let live: typeof import("../../src/lib/carter/live");
let userId = "", phoneN = 1000;
const KEYS = ["carter.on", "carter.all", "carter.sending", "agents.stopAll", "ai.enabled", "ai.monthlyBudget", "carter.training"];
let settings: { key: string; value: unknown }[] = [];
const set = (key: string, value: number) => db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
/** 10 AM Arizona, at least `days` from now, on a day he may text. */

const later = (days: number) => { let t = Math.floor(Date.now() / DAY) * DAY + 17 * H + days * DAY; while (!inContactWindow(new Date(t))) t += DAY; return new Date(t); };

before(async () => {
  if (skip) return;
  ({ db } = await import("../../src/lib/db"));
  live = await import("../../src/lib/carter/live");
  settings = (await db.setting.findMany({ where: { key: { in: KEYS } } })) as typeof settings;
  await set("agents.stopAll", 0); await set("ai.enabled", 1); await set("ai.monthlyBudget", 1000);
  userId = (await db.user.create({ data: { name: "Riley Rep", email: `${tag}@example.test`, passwordHash: "x", roleId: (await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } })).id } })).id;
});
after(async () => {
  if (skip) return;
  const customer = { OR: [{ displayName: { startsWith: tag } }, { displayName: `${tag} (Carter test)` }] };
  await db.carterCase.deleteMany({ where: { opportunity: { customer } } });
  await db.textMessage.deleteMany({ where: { OR: [{ customer }, { phone: "+14805559999" }] } });
  for (const t of [db.activity, db.contract, db.quote, db.appointment, db.opportunity] as unknown as { deleteMany(a: object): Promise<unknown> }[]) await t.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.auditLog.deleteMany({ where: { userId } });
  await db.user.delete({ where: { id: userId } });
  await db.setting.deleteMany({ where: { key: { in: KEYS } } });
  for (const s of settings) await db.setting.create({ data: { key: s.key, value: s.value as object } });
  await db.$disconnect();
});

const deal = async (hoursAgo = 100, c: object = {}) => {
  const { salesStage } = await import("../../src/lib/sales-flow");
  const cust = await db.customer.create({ data: { displayName: `${tag} Pat`, firstName: "Pat", phone: `+1480555${phoneN++}`, ...c } });
  const o = await db.opportunity.create({ data: { title: tag, customerId: cust.id, ownerId: userId, stageId: (await salesStage("quote_presented")).id } });
  await db.appointment.create({ data: { type: "sales", status: "ran", customerId: cust.id, opportunityId: o.id, assignedToId: userId, startAt: new Date(Date.now() - (hoursAgo + 1) * H), endAt: new Date(Date.now() - hoursAgo * H) } });
  return { opp: o.id, cust: cust.id, phone: cust.phone! };
};
const caseOf = (opp: string) => db.carterCase.findFirstOrThrow({ where: { opportunityId: opp }, include: { messages: { orderBy: { createdAt: "asc" } }, opportunity: { include: { stage: true } } } });
const wrote = (d: { cust: string; phone: string }, body: string, at = new Date()) => db.textMessage.create({ data: { customerId: d.cust, phone: d.phone, direction: "in", body, sentAt: at } });

test("off: nothing happens; on: he only takes a deal past 72 hours, and it comes off the rep's name", { skip }, async () => {
  const d = await deal(), fresh = await deal(10);
  await set("carter.all", 1);
  assert.deepEqual(await live.carterTick(), { taken: 0, closed: 0, drafted: 0, sent: 0, note: null });
  assert.equal(await db.carterCase.count({ where: { opportunityId: d.opp } }), 0);
  await set("carter.on", 1); await set("carter.all", 0);
  await assert.rejects(live.takeOver(fresh.opp, userId), /can't take this deal yet/);
  await live.takeOver(d.opp, userId);
  assert.equal(await live.takeOver(d.opp, userId), null);
  const c = await caseOf(d.opp);
  assert.deepEqual([c.repId, c.opportunity.ownerId, c.opportunity.stage.key], [userId, null, "rehash"]);
  await live.giveBack(c.id, userId);
  assert.equal((await caseOf(d.opp)).opportunity.ownerId, userId);
});

test("sending off keeps the text here; sending on texts once, saying how to stop", { skip }, async () => {
  const d = await deal();
  await live.takeOver(d.opp, userId);
  await live.carterTick(later(2));
  let m = (await caseOf(d.opp)).messages;
  assert.equal(texted.length, 0);
  assert.deepEqual([m.length, m[0].status], [1, "draft"]);
  assert.match(m[0].body, /^Hey Pat, this is Carter with Ryze Outdoor Creations\. .*Reply STOP to opt out\.$/);
  await assert.rejects(live.approveMessage(m[0].id, null, userId), /Sending is off/);
  await set("carter.sending", 1);
  await assert.rejects(live.approveMessage(m[0].id, "Hey Pat, it's Carter.", userId, later(2)), /has to say how to opt out/);
  await Promise.allSettled([live.approveMessage(m[0].id, null, null, later(2)), live.approveMessage(m[0].id, null, null, later(2))]);
  assert.equal(texted.length, 1);
  const auto = await deal();
  await live.takeOver(auto.opp, userId);
  await Promise.all([live.carterTick(later(2)), live.carterTick(later(2))]);
  assert.equal(texted.length, 2);
  m = (await caseOf(auto.opp)).messages;
  assert.deepEqual([m.length, m[0].status], [1, "sent"]);
});

test("outside contact hours nothing is written or sent", { skip }, async () => {
  const d = await deal(), n = texted.length;
  await live.takeOver(d.opp, userId);
  await live.carterTick(new Date(later(2).getTime() + 12 * H));
  assert.equal((await caseOf(d.opp)).messages.length, 0);
  assert.equal(texted.length, n);
});

test("he answers: ready to sign raises an alert, a person pauses him, no closes it, STOP is never answered", { skip }, async () => {
  const reply = async (body: string, answer: string) => {
    const d = await deal(), n = texted.length;
    await live.takeOver(d.opp, userId);
    await wrote(d, body); says = answer;
    await live.carterTick(new Date(), true);
    await live.carterTick(new Date(), true);
    const c = await caseOf(d.opp);
    return { status: c.status, signal: c.signal, sent: texted.slice(n), reason: c.reason };
  };
  assert.deepEqual(await reply("ok how do we sign", "INTERESTED\nGreat, someone will reach out today."), { status: "active", signal: "interested", reason: null,
    sent: ["Hey Pat, this is Carter with Ryze Outdoor Creations. Great, someone will reach out today. Reply STOP to opt out."] });
  const p = await reply("can a real person call me", "PERSON\nOf course.");
  assert.deepEqual([p.status, p.signal, p.sent.length], ["paused", "person", 1]);
  const v = await reply("price was too high but thursday works", "VISIT\nWHY: price over budget\nThursday sounds good. Someone will confirm the time.");
  assert.deepEqual([v.status, v.signal, v.sent.length], ["paused", "visit", 1]);
  assert.doesNotMatch(v.sent[0], /WHY|VISIT/);
  assert.equal((await db.activity.findFirstOrThrow({ where: { type: "carter", body: { startsWith: live.WHY }, customer: { displayName: { startsWith: tag } } } })).body, "Why they didn't sign: price over budget");
  const no = await reply("we went with someone else", "DECLINED");
  assert.deepEqual([no.status, no.sent.length], ["closed", 0]);
  const stop = await reply("Stop.", "OK\nshould never be sent");
  assert.deepEqual([stop.status, stop.sent.length, stop.reason], ["closed", 0, "They texted STOP"]);
  says = "Still picturing turf for the kids?";
});

test("someone at Ryze answered first, the deal was lost, or the red switch is on: he stays quiet", { skip }, async () => {
  const a = await deal(), b = await deal(), c = await deal(), n = texted.length;
  for (const d of [a, b, c]) await live.takeOver(d.opp, userId);
  await wrote(a, "any news?", new Date(Date.now() + 1000));
  await db.textMessage.create({ data: { customerId: a.cust, phone: a.phone, direction: "out", body: "It's Riley", userId, sentAt: new Date(Date.now() + 2000) } });
  await live.carterTick(new Date(Date.now() + 5000), true);
  await db.opportunity.update({ where: { id: b.opp }, data: { stageId: (await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", isLost: true } })).id } });
  await wrote(b, "hello?"); await live.carterTick(new Date(), true);
  assert.equal((await caseOf(b.opp)).status, "closed");
  await wrote(c, "hello?"); await set("agents.stopAll", 1); await live.carterTick(new Date(), true); await set("agents.stopAll", 0);
  assert.equal(texted.length, n);
});

test("phone test: texts the Owner's phone with sending off, and answers though the number is another customer's", { skip }, async () => {
  await set("carter.sending", 0);
  const other = await deal(10, { phone: "+14805559999" }), n = texted.length;
  const m = await live.startPhoneTest("(480) 555-9999", tag, userId);
  assert.equal(m.status, "sent");
  await wrote(other, "what about pavers?"); says = "OK\nPavers work great with turf.";
  await live.carterTick(new Date(), true);
  assert.deepEqual([texted.length - n, texted.at(-1)], [2, "Pavers work great with turf."]);
});

test("training: he reads the Owner's cards and product facts, and a deleted card stays gone", { skip }, async () => {
  const t = await import("../../src/lib/carter/training");
  const before = (await t.trainingCards()).length;
  await t.saveCard({ id: "", when: "My dog digs", how: "Tell them about the paw-proof edge." }, userId);
  await t.deleteCard("hoa", userId);
  assert.equal((await t.trainingCards()).length, before);
  says = "OK\nIt does warm up in full sun.";
  const r = await live.practice([{ from: "customer", text: "does turf get hot in summer?" }]);
  assert.deepEqual(r, { text: "It does warm up in full sun.", signal: null, why: null });
  assert.match(asked!.system, /paw-proof edge/);
  assert.match(asked!.system, /Product facts you may use:/);
  assert.doesNotMatch(asked!.system, /waiting on the HOA/);
  assert.match(asked!.system, /Only a clear no/);
  await assert.rejects(t.saveCard({ id: "", when: " ", how: "x" }, userId), /Fill in both/);
});

test("his answers leave out the customer's name", { skip }, async () => {
  says = "OK\nThat's fair, Jordan. Jordan, is it the price, Jordan?";
  assert.equal((await live.practice([{ from: "customer", text: "too expensive" }])).text, "That's fair. Is it the price?");
  assert.match(asked!.system, /Never use the customer's name/);
  assert.equal(live.dropName("Dawn, that helps. Mornings at dawn are cooler, Dawn!", "Dawn"), "That helps. Mornings at dawn are cooler!");
});

test("they were talking and went quiet: one check-in after two days, not one every hour", { skip }, async () => {
  await set("carter.sending", 1);
  await db.carterCase.updateMany({ where: { status: "active" }, data: { status: "paused" } });
  const d = await deal(), n = texted.length;
  await live.takeOver(d.opp, userId);
  await wrote(d, "let me think about it"); says = "OK\nWhat would you want to think through?";
  await live.carterTick(new Date(), true);
  says = "Here's a way to do it in two phases. Want to see it?";
  await Promise.all([live.carterTick(later(3)), live.carterTick(later(3))]);
  // Texts are saved at the real time; put this one at the time the round ran.
  await db.textMessage.updateMany({ where: { customerId: d.cust, body: says }, data: { sentAt: later(3) } });
  await live.carterTick(new Date(later(3).getTime() + H));
  assert.equal(texted.length - n, 2);
  assert.deepEqual((await caseOf(d.opp)).messages.map((m) => m.step), [null, -1]);
});
