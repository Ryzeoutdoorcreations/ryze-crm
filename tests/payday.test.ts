import test from "node:test";
import assert from "node:assert/strict";
import { azDay, nextPayday, type PaySchedule } from "../src/lib/payday";
import { SETTING_DEFAULTS } from "../src/lib/settings";

const s = { weekday: SETTING_DEFAULTS["commissions.payWeekday"], frequency: SETTING_DEFAULTS["commissions.payFrequency"], anchor: SETTING_DEFAULTS["commissions.payAnchor"] } as PaySchedule;
const next = (iso: string) => azDay(nextPayday(s, new Date(iso)));

test("commission paydays are every other Friday, with January 8, 2027 as one (David 2026-12-30)", () => {
  assert.equal(next("2026-12-30T17:33:00Z"), "2027-01-08");
  assert.equal(next("2027-01-01T19:00:00Z"), "2027-01-08");
  assert.equal(next("2027-01-08T06:59:00Z"), "2027-01-08"); // still Jan 7 in Arizona
  assert.equal(next("2027-01-08T07:00:00Z"), "2027-01-22"); // finalized on payday goes to the next one
});
