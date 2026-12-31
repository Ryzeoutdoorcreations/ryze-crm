import test from "node:test";
import assert from "node:assert/strict";
import { azDay, nextPayday, paydayFor, trueUpPayday, type PaySchedule } from "../src/lib/payday";
import { SETTING_DEFAULTS } from "../src/lib/settings";

const s = { weekday: SETTING_DEFAULTS["commissions.payWeekday"], frequency: SETTING_DEFAULTS["commissions.payFrequency"], anchor: SETTING_DEFAULTS["commissions.payAnchor"] } as PaySchedule;
const next = (iso: string) => azDay(nextPayday(s, new Date(iso)));

test("commission paydays are every other Friday, with January 8, 2027 as one (David 2026-12-30)", () => {
  assert.equal(next("2026-12-30T17:33:00Z"), "2027-01-08");
  assert.equal(next("2027-01-01T19:00:00Z"), "2027-01-08");
  assert.equal(next("2027-01-08T06:59:00Z"), "2027-01-08"); // still Jan 7 in Arizona
  assert.equal(next("2027-01-08T07:00:00Z"), "2027-01-22"); // finalized on payday goes to the next one
});

test("the cutoff is the Friday before payday (David 2026-12-30)", () => {
  const cut = SETTING_DEFAULTS["commissions.cutoffDays"];
  const pay = (earned: string | null, now: string) => azDay(paydayFor(s, cut, earned ? new Date(`${earned}T20:00:00-07:00`) : null, new Date(`${now}T09:00:00-07:00`)));
  assert.equal(pay("2027-01-15", "2027-01-18"), "2027-01-22"); // earned on the cutoff day, finalized after it: still on time
  assert.equal(pay("2027-01-16", "2027-01-18"), "2027-02-05");
  assert.equal(pay("2027-01-20", "2027-01-20"), "2027-02-05");
  assert.equal(pay("2027-01-04", "2027-01-30"), "2027-02-05"); // earned long ago, finalized late: the next payday
  assert.equal(pay(null, "2027-02-01"), "2027-02-05"); // true-ups have no cutoff
});

test("a true-up never goes out before the job's own commission", () => {
  const jan22 = new Date("2027-01-22T19:00:00Z"), feb5 = new Date("2027-02-05T19:00:00Z"), feb19 = new Date("2027-02-19T19:00:00Z");
  assert.equal(trueUpPayday(feb5, { payDate: jan22, paidAt: jan22 }), feb5);
  assert.equal(trueUpPayday(feb5, { payDate: feb19, paidAt: null }), feb19); // finished Jan 30, after the Jan 29 cutoff
  assert.equal(trueUpPayday(feb5, { payDate: feb19, paidAt: jan22 }), feb5); // already paid early
  assert.equal(trueUpPayday(feb5, null), feb5);
});
