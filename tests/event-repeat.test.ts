import { test } from "node:test";
import assert from "node:assert/strict";
import { eventDates, monthlyChoices, splitCost } from "../src/lib/event-repeat";

const starts = (first: string, last: string, r: Parameters<typeof eventDates>[2]) => eventDates(first, last, r).map((d) => d.startDay);

test("every week and every other week", () => {
  assert.deepEqual(starts("2027-01-02", "", { mode: "weekly", weekdays: [6], every: 1, until: "2027-01-23" }), ["2027-01-02", "2027-01-09", "2027-01-16", "2027-01-23"]);
  assert.deepEqual(starts("2027-01-02", "", { mode: "weekly", weekdays: [6], every: 2, until: "2027-01-31" }), ["2027-01-02", "2027-01-16", "2027-01-30"]);
});
test("every month: 2nd Saturday, last Saturday, the 31st", () => {
  assert.deepEqual(starts("2026-12-12", "", { mode: "monthly", on: "nth", until: "2027-03-31" }), ["2026-12-12", "2027-01-09", "2027-02-13", "2027-03-13"]);
  assert.deepEqual(starts("2027-01-30", "", { mode: "monthly", on: "last", until: "2027-04-30" }), ["2027-01-30", "2027-02-27", "2027-03-27", "2027-04-24"]);
  assert.deepEqual(starts("2027-01-31", "", { mode: "monthly", on: "date", until: "2027-05-31" }), ["2027-01-31", "2027-03-31", "2027-05-31"]);
  // A 5th Saturday can't be "the 5th": it falls back to the last one.
  assert.deepEqual(starts("2027-01-30", "", { mode: "monthly", on: "nth", until: "2027-02-28" }), ["2027-01-30", "2027-02-27"]);
  assert.deepEqual(monthlyChoices("2027-02-27").map((c) => c.label), ["The 4th Saturday of the month", "The last Saturday of the month", "The 27th of the month"]);
});
test("a weekend show keeps its length", () => {
  assert.deepEqual(eventDates("2027-01-29", "2027-01-31", { mode: "monthly", on: "last", until: "2027-02-28" }),
    [{ startDay: "2027-01-29", endDay: "2027-01-31" }, { startDay: "2027-02-26", endDay: "2027-02-28" }]);
});
test("bad choices say why", () => {
  assert.throws(() => eventDates("2027-01-02", "", { mode: "dates", dates: [""] }), /Tap at least one day/);
  assert.throws(() => eventDates("2027-01-02", "2027-01-01", { mode: "monthly", on: "nth", until: "2027-03-01" }), /last day/);
  assert.throws(() => eventDates("2027-01-02", "", { mode: "monthly", on: "nth", until: "2026-03-01" }), /end on or after/);
});
test("a total splits to the cent", () => assert.deepEqual(splitCost(100, 3), [33.34, 33.33, 33.33]));
