// Apex scorecard + Carter clock: the engineering handoff's acceptance fixtures (Apex/Carter package v1.0, 2026-12-19).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountabilityCategory, accountabilityTotal, approverFor, classFor, discountFrequencyFlag, productionPoints, scorecard, type RepInputs } from "../src/lib/apex/score";
import { admitReservations, alertsCrossed, evaluateCycle, repActive, inContactWindow, internalAlertOk, nextContactTime, repShareProposal } from "../src/lib/carter/cycle";

const close = (a: number, b: number, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("rolling revenue bands: $150K, $200K, $300K, $350K → 18, 24, 27, 30", () => {
  assert.equal(productionPoints("revenue", 150_000).points, 18);
  assert.equal(productionPoints("revenue", 200_000).points, 24);
  assert.equal(productionPoints("revenue", 300_000).points, 27);
  assert.equal(productionPoints("revenue", 350_000).points, 30);
  assert.equal(productionPoints("revenue", 149_999.99).points, 0);
});

const full: RepInputs = { revenue: 310_000, sales: 20, avgTicket: 15_500, won: 36, scheduled: 100, sits: 90,
  followUp: { done: 9, required: 10 }, punctuality: { done: 19, required: 20 }, onMyWay: { done: 5, required: 5 }, debrief: { done: 5, required: 5 }, mod: { done: 3, required: 3 } };

test("worked example: $310K, 36%, $15,500, 90% follow-up, 95% punctual → 88 meets expectations", () => {
  const s = scorecard(full);
  assert.equal(s.provisional, false);
  close(s.total!, 88);
  assert.equal(s.scoreClass, "meets");
  close(s.accountabilityPoints!, 29);
});

test("close rate: 4 won of 12 scheduled (cancellations in), 10 sits → 33.33%, official", () => {
  const s = scorecard({ ...full, won: 4, scheduled: 12, sits: 10 });
  close(s.closeRate, 33.333);
  assert.equal(s.production[1].measurable, true);
});

test("9 sits or 6 sales → provisional, no official total", () => {
  assert.equal(scorecard({ ...full, sits: 9 }).total, null);
  assert.equal(scorecard({ ...full, sales: 6 }).provisional, true);
  assert.ok(scorecard({ ...full, sales: 6 }).measurable < 100);
});

test("punctuality: 95% → 5 points, 90% → about 4.74", () => {
  close(accountabilityCategory("punctuality", { done: 95, required: 100 }).points!, 5);
  close(accountabilityCategory("punctuality", { done: 90, required: 100 }).points!, 4.7368);
});

test("MOD has no required events, 22 of remaining 25 earned → 26.4 of 30; unknown data never redistributes", () => {
  const cats = [accountabilityCategory("followUp", { done: 10, required: 10 }), accountabilityCategory("punctuality", { done: 1, required: 1 }),
    accountabilityCategory("onMyWay", { done: 2, required: 5 }), accountabilityCategory("debrief", { done: 1, required: 1 }), accountabilityCategory("mod", { done: 0, required: 0 })];
  close(accountabilityTotal(cats).official!, 26.4);
  const unknown = [...cats.slice(0, 4), accountabilityCategory("mod", { done: 0, required: null })];
  assert.equal(accountabilityTotal(unknown).official, null);
  assert.equal(scorecard({ ...full, mod: { done: 0, required: null } }).provisional, true);
});

test("score classes are inclusive lower bounds", () => {
  assert.equal(classFor(69.99), "unacceptable");
  assert.equal(classFor(70), "needs_improvement");
  assert.equal(classFor(80), "meets");
  assert.equal(classFor(90), "exceeds");
  assert.equal(classFor(95), "elite");
});

test("discount frequency: exactly 50% no flag, above 50% flags, needs 7 sold jobs", () => {
  assert.equal(discountFrequencyFlag(8, 4), false);
  assert.equal(discountFrequencyFlag(8, 5), true);
  assert.equal(discountFrequencyFlag(6, 6), false);
});

test("approval ladder: 10% rep, 10.01% MOD, 15% MOD, 15.01% Owner/Super Admin; Carter always needs approval", () => {
  assert.equal(approverFor(10), "rep");
  assert.equal(approverFor(10.01), "mod");
  assert.equal(approverFor(15), "mod");
  assert.equal(approverFor(15.01), "owner_or_super_admin");
  assert.notEqual(approverFor(2, "carter"), "rep");
});

// ── Carter clock ──
const H = 3_600_000;
const t0 = new Date("2026-12-21T21:00:00Z"); // Monday 2 PM Arizona
const at = (h: number) => new Date(t0.getTime() + h * H);

test("Monday 2 PM completion transfers Thursday 2 PM", () => {
  assert.equal(evaluateCycle({ completedAt: t0, value: 10_000 }, at(71.9)).state, "rep_exclusive");
  const c = evaluateCycle({ completedAt: t0, value: 10_000 }, at(72));
  assert.equal(c.state, "would_transfer");
  assert.equal(c.cutoff!.toISOString(), "2026-12-24T21:00:00.000Z");
});

test("$19,999.99 vs $20,000 at risk: only the second is high value", () => {
  assert.equal(evaluateCycle({ completedAt: t0, value: 19_999.99 }, at(1)).highValue, false);
  assert.equal(evaluateCycle({ completedAt: t0, value: 20_000 }, at(1)).highValue, true);
});

test("rep called without answer and never texted → missed at cutoff; later text makes it compliant", () => {
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, repCallAt: at(10) }, at(73)).followUp, "missed");
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, repCallAt: at(10), repTextAfterCallAt: at(11) }, at(73)).followUp, "compliant");
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, repCallAt: at(49) }, at(73)).followUp, "missed", "call after hour 48");
});

test("before call logging existed (Dec 20, 2026), follow-up is unknown, never missed", () => {
  const old = new Date("2026-12-14T21:00:00Z");
  assert.equal(evaluateCycle({ completedAt: old, value: 1 }, new Date("2026-12-20T21:00:00Z")).followUp, "unknown");
});

test("sale at hour 72 concurrent with the transfer: the verified sale wins", () => {
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, soldAt: at(72) }, at(72)).state, "sold");
});

test("signed pending at hour 72, failure at hour 90 → protected, then rep recovery until hour 114", () => {
  const p = { since: at(60) };
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, pending: p }, at(80)).state, "protected");
  const failed = { since: at(60), failedAt: at(90) };
  const c = evaluateCycle({ completedAt: t0, value: 1, pending: failed }, at(100));
  assert.equal(c.state, "rep_exclusive");
  assert.equal(c.cutoff!.getTime(), at(114).getTime());
  assert.equal(evaluateCycle({ completedAt: t0, value: 1, pending: failed }, at(114)).state, "would_transfer");
});

test("unknown completion time holds for management", () => {
  assert.equal(evaluateCycle({ completedAt: null, value: 1 }, at(200)).state, "hold");
});

test("$2,000 commission basis: $500 compliant, $0 missed, review when unknown; nurture zero", () => {
  assert.equal(repShareProposal(2000, "compliant").amount, 500);
  assert.equal(repShareProposal(2000, "missed").amount, 0);
  assert.equal(repShareProposal(2000, "unknown").review, true);
  assert.equal(repShareProposal(2000, "compliant", true).amount, 0);
});

test("Sunday 4 PM local outbound with Monday holiday → Tuesday 9 AM", () => {
  // Sun 2027-01-17 16:00 AZ; Mon 2027-01-18 is MLK Day.
  const sun4 = new Date("2027-01-17T23:00:00Z");
  assert.equal(inContactWindow(sun4), false);
  assert.equal(nextContactTime(sun4)!.toISOString(), "2027-01-19T16:00:00.000Z");
  assert.equal(nextContactTime(sun4, null), null, "unknown time zone holds");
});

test("internal alert hours: management 6 AM–9 PM, reps 7 AM–8 PM (Arizona)", () => {
  assert.equal(internalAlertOk(new Date("2026-12-21T13:00:00Z"), "management"), true); // 6 AM
  assert.equal(internalAlertOk(new Date("2026-12-21T13:00:00Z"), "rep"), false);
  assert.equal(internalAlertOk(new Date("2026-12-22T04:00:00Z"), "management"), false); // 9 PM
});

test("$249 settled + two concurrent $1 reservations → only one admitted; thresholds once", () => {
  assert.deepEqual(admitReservations(24_900, [], [100, 100]), [true, false]);
  assert.deepEqual(alertsCrossed(120, 190), [125, 187.5]);
  assert.deepEqual(alertsCrossed(190, 250), [225, 250]);
});

test("Carter: a rep still actively working the deal after 72 hours keeps it (David 2026-12-20)", () => {
  const done = new Date("2026-12-21T21:00:00Z"), now = new Date("2026-12-25T21:00:00Z");
  const base = { completedAt: done, value: 15_000 };
  assert.equal(evaluateCycle(base, now).state, "would_transfer");
  assert.equal(evaluateCycle({ ...base, repLastTouchAt: new Date("2026-12-24T22:00:00Z") }, now).state, "rep_exclusive", "touched 47 h ago");
  assert.equal(evaluateCycle({ ...base, repLastTouchAt: new Date("2026-12-23T20:00:00Z") }, now).state, "would_transfer", "last touch 49 h ago");
  assert.equal(evaluateCycle({ ...base, repNextAt: new Date("2026-12-27T17:00:00Z") }, now).state, "rep_exclusive", "follow-up booked ahead");
  assert.equal(repActive({ ...base, repNextAt: new Date("2026-12-20T17:00:00Z") }, now), false, "a past follow-up doesn't count");
});
