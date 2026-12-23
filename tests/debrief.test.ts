import assert from "node:assert/strict";
import { test } from "node:test";
import { debriefState } from "../src/lib/debrief";

const now = new Date("2026-12-23T12:00:00-07:00");
const base = { status: "ran", startAt: new Date("2026-12-22T09:00:00-07:00"), endAt: new Date("2026-12-22T11:00:00-07:00"), isTest: false, outcome: null, signed: false };

test("the rep's answer wins over everything else", () => {
  assert.equal(debriefState({ ...base, outcome: "no_sale", signed: true }, now), "no_sale");
  assert.equal(debriefState({ ...base, outcome: "sold", status: "cancelled" }, now), "sold");
});

test("ran with no answer is waiting; over but never marked is unmarked", () => {
  assert.equal(debriefState(base, now), "waiting");
  assert.equal(debriefState({ ...base, status: "confirmed" }, now), "unmarked");
});

test("a signed deal doesn't owe a debrief", () => {
  assert.equal(debriefState({ ...base, signed: true }, now), "signed");
});

test("nothing for upcoming, still running, no-show, test or pre-debrief appointments", () => {
  assert.equal(debriefState({ ...base, status: "scheduled", startAt: new Date("2026-12-24T09:00:00-07:00"), endAt: new Date("2026-12-24T11:00:00-07:00") }, now), null);
  assert.equal(debriefState({ ...base, status: "confirmed", startAt: new Date("2026-12-23T11:00:00-07:00"), endAt: new Date("2026-12-23T13:00:00-07:00") }, now), null);
  assert.equal(debriefState({ ...base, status: "no_show" }, now), null);
  assert.equal(debriefState({ ...base, isTest: true }, now), null);
  assert.equal(debriefState({ ...base, startAt: new Date("2026-11-20T09:00:00-07:00"), endAt: new Date("2026-11-20T11:00:00-07:00") }, now), null);
});
