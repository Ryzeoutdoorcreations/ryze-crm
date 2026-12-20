// How appointment starts are recorded and flagged (src/lib/appointment-start.ts). David 2026-12-20: opening a drawing,
// quote or design starts it ("skipped Start"); more than a quarter mile from the house or location off gets flagged.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { canStartNow, skippedStart, startFlag, startVia, VIA_WORDS } from "../src/lib/appointment-start";

const house = { latitude: 33.3, longitude: -111.84 };
const at = new Date("2026-12-19T18:00:00-07:00");

test("unknown or missing 'via' counts as the Start button", () => {
  assert.equal(startVia("drawing"), "drawing");
  assert.equal(startVia("alert"), "alert");
  assert.equal(startVia("hack"), "button");
  assert.equal(startVia(undefined), "button");
  assert.ok(VIA_WORDS.quote.includes("quote"));
});

test("only drawing / quote / design starts count as skipped", () => {
  for (const v of ["drawing", "quote", "design"]) assert.equal(skippedStart(v), true);
  for (const v of ["button", "home", "calendar", "alert", null]) assert.equal(skippedStart(v), false);
});

test("location flags: none at the house, 'away' past a quarter mile, 'no_location' with no pin", () => {
  assert.equal(startFlag({ startedAt: at, startedLat: 33.3005, startedLng: -111.8405 }, house), null);
  assert.equal(startFlag({ startedAt: at, startedLat: 33.31, startedLng: -111.84 }, house), "away"); // ~0.7 mi
  assert.equal(startFlag({ startedAt: at, startedLat: null, startedLng: null }, house), "no_location");
  assert.equal(startFlag({ startedAt: null, startedLat: null, startedLng: null }, house), null);
  // house pin unknown: can't say they were away
  assert.equal(startFlag({ startedAt: at, startedLat: 34, startedLng: -112 }, { latitude: null, longitude: null }), null);
});

test("Start only on the appointment's day while booked", () => {
  const now = new Date("2026-12-19T17:50:00-07:00");
  assert.equal(canStartNow({ status: "confirmed", startAt: at, startedAt: null }, now), true);
  assert.equal(canStartNow({ status: "ran", startAt: at, startedAt: null }, now), false);
  assert.equal(canStartNow({ status: "confirmed", startAt: at, startedAt: now }, now), false);
  assert.equal(canStartNow({ status: "confirmed", startAt: at, startedAt: null }, new Date("2026-12-20T09:00:00-07:00")), false);
});
