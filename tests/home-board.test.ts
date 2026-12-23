import test from "node:test";
import assert from "node:assert/strict";
import { boardFor, boardSpans, canSetGoal, changeNote, pointsNote, rate, splitDay } from "../src/lib/home-board-core";

const role = (key: string, name = key) => ({ key, name });

test("who sees which scoreboard", () => {
  for (const r of [role("owner"), role("general_manager", "Admin"), role("role_1", "Super Admin"), role("production_manager", "Production Manager"), role("role_3", " production manager ")]) assert.equal(boardFor(r), "company", r.name);
  assert.equal(boardFor(role("sales_rep", "Sales Rep")), "rep");
  for (const k of ["setter", "installer", "event_staff", "office", "sales_manager"]) assert.equal(boardFor(role(k)), null, k);
  assert.equal(boardFor(role("x", "Assistant Production Manager Trainee")), null);
});
test("the Production Manager sees the goal but can't change it", () => {
  assert.equal(canSetGoal(role("production_manager", "Production Manager")), false);
  assert.equal(canSetGoal(role("x", "Super Admin")), true);
  assert.equal(canSetGoal(role("sales_rep")), false);
});
test("periods are Arizona days and compare with the same stretch before", () => {
  const now = new Date("2026-12-23T06:30:00Z"); // still Dec 22, 11:30 PM in Arizona
  const d = boardSpans("day", now), m = boardSpans("month", now);
  assert.equal(d.span.gte.toISOString(), "2026-12-22T07:00:00.000Z");
  assert.equal(d.prev!.lt.toISOString(), "2026-12-22T06:30:00.000Z");
  assert.equal(m.span.gte.toISOString(), "2026-12-01T07:00:00.000Z");
  assert.equal(m.prev!.gte.toISOString(), "2026-11-01T07:00:00.000Z");
  assert.equal(m.prev!.lt.toISOString(), "2026-11-23T06:30:00.000Z");
  assert.equal(boardSpans("year", now).prev, null);
  // Jan compares with Dec; Mar 31 never runs past the end of February.
  assert.equal(boardSpans("month", new Date("2027-01-05T20:00:00Z")).prev!.gte.toISOString(), "2026-12-01T07:00:00.000Z");
  assert.equal(boardSpans("month", new Date("2027-03-31T20:00:00Z")).prev!.lt.toISOString(), "2027-03-01T07:00:00.000Z");
});
test("notes", () => {
  assert.deepEqual(changeNote(112, 100, "last month"), { text: "Up 12% from last month", tone: "good" });
  assert.equal(changeNote(100, 0, "x"), null);
  assert.deepEqual(pointsNote(33, 34, "x"), { text: "Down 1 point from x", tone: "bad" });
  assert.equal(pointsNote(null, 40, "x"), null);
  assert.equal(rate(1, 0), null);
});
test("my day: next, rest and earlier", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 22, h));
  const x = (id: string, h: number, o: object = {}) => ({ id, startAt: at(h), endAt: at(h + 1), timed: true, done: false, ...o });
  const r = splitDay([x("later", 20), x("ran", 14, { done: true }), x("now", 16), x("anytime", 19, { timed: false }), x("late", 9, { overdue: true, endAt: at(24) }), x("past", 10)], new Date(at(16).getTime() + 60_000));
  assert.equal(r.next?.id, "now");
  assert.deepEqual(r.rest.map((i) => i.id), ["late", "anytime", "later"]);
  assert.deepEqual(r.earlier.map((i) => i.id), ["past", "ran"]);
});
