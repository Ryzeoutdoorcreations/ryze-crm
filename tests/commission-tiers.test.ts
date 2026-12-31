import test from "node:test";
import assert from "node:assert/strict";
import { addMonths, monthOf, monthRange, monthSpan, onTiers, parseTiers, rateForMonth, ratioPct, trueUpAmount } from "../src/lib/commission-tiers";
import { SETTING_DEFAULTS } from "../src/lib/settings";

const base = SETTING_DEFAULTS["commissions.baseRatePercent"], tiers = parseTiers(SETTING_DEFAULTS["commissions.tiers"]);
const rate = (sales: number, sits: number) => rateForMonth(sales, sits, base, tiers);

test("the addendum's own examples", () => {
  assert.equal(rate(3, 18), 8);
  assert.equal(rate(5, 22), 10);
  assert.equal(rate(8, 24), 11);
  const up = (total: number, earned: number) => trueUpAmount({ expected: total * 0.08, deductions: 0, details: { ratePct: 8, contractTotal: total } }, earned, total).amount;
  assert.equal(up(85_000, 10), 1700);
  assert.equal(up(110_000, 11), 3300);
  assert.equal(up(110_000, 8), 0);
});

test("tier edges use the raw counts, and 40% and up earns the top rate", () => {
  assert.equal(rate(1, 5), 10);
  assert.equal(rate(199, 1000), 8);
  assert.equal(rate(1999, 10_000), 8); // 19.99%: never rounds up
  assert.equal(ratioPct(1999, 10_000), 19.9);
  assert.equal(rate(3, 10), 11);
  assert.equal(rate(9, 10), 11);
  assert.equal(rate(0, 0), 8);
  assert.equal(rate(1, 0), 11);
});

test("deductions the first commission couldn't cover come off the true-up", () => {
  const p = { expected: 800, deductions: 900, details: { ratePct: 8, contractTotal: 10_000, overageTaken: 0, other: 50 } };
  const up = trueUpAmount(p, 11, 10_000);
  assert.deepEqual([up.gross, up.carried, up.amount], [300, 150, 150]); // same as 1,100 − 950 in one payment
  assert.equal(trueUpAmount({ ...p, deductions: 5000 }, 11, 10_000).amount, 0);
});

test("a commission already paid at 10% only gets the last 1%, and nothing is ever taken back", () => {
  const p = { expected: 5000, deductions: 0, details: { ratePct: 10, contractTotal: 50_000 } };
  assert.equal(trueUpAmount(p, 11, 50_000).amount, 500);
  assert.equal(trueUpAmount(p, 8, 50_000).amount, 0);
});

test("months are Arizona months", () => {
  assert.equal(monthOf(new Date("2027-02-01T06:59:00Z")), "2027-01");
  assert.equal(monthOf(new Date("2027-02-01T07:00:00Z")), "2027-02");
  assert.equal(monthSpan("2026-12").lt.toISOString(), "2027-01-01T07:00:00.000Z");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.deepEqual(monthRange("2026-11", "2027-01"), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(monthRange("2027-01", "2026-12"), []);
});

test("only sales from appointments set on or after the signed date, in a covered month, are on the tiers", () => {
  const x = { month: "2027-01", from: "2027-01", signedOn: "2026-12-15", apptSetOn: "2026-12-15" };
  assert.ok(onTiers(x));
  assert.ok(!onTiers({ ...x, apptSetOn: "2026-12-14" }));
  assert.ok(!onTiers({ ...x, month: "2026-12" }));
  assert.ok(!onTiers({ ...x, signedOn: null }));
});
