// AI Command Center phase 1: targets, pace, snapshot hash and the no-AI rules (src/lib/command-center/core.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { azMonth, monthLabel, settableMonths, targetsForMonth, discountRule, installNoPoRule, judge, lowReviewRule, marginRule, monthElapsed, parseTarget, pastDueRule, reconcile, snapshotHash, stableStringify, untouchedLeadRule } from "../src/lib/command-center/core";

const DAY = 86_400_000;
const now = new Date("2026-12-18T19:00:00Z"); // noon Arizona

test("typed targets: money, percents and counts", () => {
  assert.equal(parseTarget("$120,000", "usd"), 120000);
  assert.equal(parseTarget("25%", "pct"), 25);
  assert.equal(parseTarget(" 12.5 ", "pct"), 12.5);
  assert.equal(parseTarget("7.6", "count"), 8);
  assert.equal(parseTarget("", "usd"), null, "blank clears");
  assert.equal(parseTarget("-5", "usd"), null);
  assert.equal(parseTarget("150", "pct"), null, "over 100%");
  assert.equal(parseTarget("abc", "usd"), null);
});

test("month progress uses Arizona time (UTC-7, no daylight saving)", () => {
  assert.equal(monthElapsed(new Date("2026-12-01T07:00:00Z")), 0, "midnight Dec 1 in Arizona");
  assert.equal(monthElapsed(new Date("2026-12-01T06:59:00Z")) > 0.99, true, "still Nov 30 in Arizona");
  const mid = monthElapsed(new Date("2026-12-16T19:00:00Z"));
  assert.equal(Math.round(mid * 1000) / 1000, 0.5, "noon Dec 16 is 15.5 of 31 days");
});

test("monthly goals are judged against pace; rates as they stand", () => {
  assert.equal(judge(50_000, 100_000, "cumulative", 0.4).status, "ahead");
  assert.equal(judge(37_000, 100_000, "cumulative", 0.4).status, "on_track", "within 10% of the $40k expected");
  assert.equal(judge(30_000, 100_000, "cumulative", 0.4).status, "behind");
  assert.equal(judge(30_000, 100_000, "cumulative", 0.4).expected, 40_000);
  assert.equal(judge(31, 30, "level", 0.4).status, "at_or_above");
  assert.equal(judge(29.9, 30, "level", 0.4).status, "below");
  assert.equal(judge(10, null, "level", 0.4).status, "no_target");
  assert.equal(judge(10, 0, "cumulative", 0.4).status, "no_target");
});

test("the same numbers always hash the same, whatever the key order or time taken", () => {
  const a = { takenAt: "2026-12-18T01:00:00Z", sales: { revenue: 10, sales: 1 }, reps: [{ id: "x", n: 1 }] };
  const b = { reps: [{ n: 1, id: "x" }], sales: { sales: 1, revenue: 10 }, takenAt: "2026-12-18T09:00:00Z" };
  assert.equal(snapshotHash(a), snapshotHash(b));
  assert.notEqual(snapshotHash(a), snapshotHash({ ...a, sales: { revenue: 11, sales: 1 } }));
  assert.equal(stableStringify({ b: 1, a: undefined, c: [2, { z: 1, y: 2 }] }), '{"b":1,"c":[2,{"y":2,"z":1}]}');
});

test("margin floor: under the floor is flagged, 10+ points under is critical, estimates are said so", () => {
  const out = marginRule([
    { id: "j1", number: 101, customer: "Ann", price: 20000, profit: 6000, margin: 30, estimate: false },
    { id: "j2", number: 102, customer: "Bo", price: 10000, profit: 2000, margin: 20, estimate: true },
    { id: "j3", number: 103, customer: "Cy", price: 10000, profit: 4000, margin: 40, estimate: false },
    { id: "j4", number: 104, customer: "Di", price: 0, profit: 0, margin: 0, estimate: true },
  ], 35);
  assert.deepEqual(out.map((a) => [a.subject, a.severity]), [["job:j1", "warning"], ["job:j2", "critical"]]);
  assert.match(out[1].detail, /estimates/);
  assert.match(out[0].title, /#101 Ann: 30% margin/);
});

test("discounts over the cap", () => {
  const out = discountRule([
    { id: "c1", number: 1, customer: "Ann", customerId: "a", subtotal: 10000, discount: 1600 },
    { id: "c2", number: 2, customer: "Bo", customerId: "b", subtotal: 10000, discount: 1500 },
    { id: "c3", number: 3, customer: "Cy", customerId: "c", subtotal: 0, discount: 100 },
  ], 15);
  assert.deepEqual(out.map((a) => a.subject), ["contract:c1"]);
  assert.match(out[0].title, /16% discount/);
});

test("invoices: 30 days past due is a warning, 60 critical; send date used when there's no due date", () => {
  const out = pastDueRule([
    { id: "i1", number: 1, customer: "Ann", balance: 500, dueAt: new Date(now.getTime() - 31 * DAY), issuedAt: null },
    { id: "i2", number: 2, customer: "Bo", balance: 500, dueAt: null, issuedAt: new Date(now.getTime() - 61 * DAY) },
    { id: "i3", number: 3, customer: "Cy", balance: 500, dueAt: new Date(now.getTime() - 29 * DAY), issuedAt: null },
    { id: "i4", number: 4, customer: "Di", balance: 0, dueAt: new Date(now.getTime() - 90 * DAY), issuedAt: null },
    { id: "i5", number: 5, customer: "Ed", balance: 50, dueAt: null, issuedAt: null },
  ], now);
  assert.deepEqual(out.map((a) => [a.subject, a.severity]), [["invoice:i1", "warning"], ["invoice:i2", "critical"]]);
  assert.match(out[1].detail, /past sent/);
});

test("installs in the next 3 days with no PO sent, once per job, tomorrow is critical", () => {
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const out = installNoPoRule([
    { jobId: "a", number: 1, customer: "Ann", startAt: at(20), poSent: false, poCount: 1 },
    { jobId: "a", number: 1, customer: "Ann", startAt: at(44), poSent: false, poCount: 1 },
    { jobId: "b", number: 2, customer: "Bo", startAt: at(48), poSent: false, poCount: 0 },
    { jobId: "c", number: 3, customer: "Cy", startAt: at(30), poSent: true, poCount: 1 },
    { jobId: "d", number: 4, customer: "Di", startAt: at(100), poSent: false, poCount: 0 },
    { jobId: "e", number: 5, customer: "Ed", startAt: at(-2), poSent: false, poCount: 0 },
  ], now);
  assert.deepEqual(out.map((a) => [a.subject, a.severity]), [["job:a", "critical"], ["job:b", "warning"]]);
  assert.match(out[0].detail, /drafted but none sent/);
  assert.match(out[1].detail, /No purchase order/);
});

test("untouched leads and low reviews", () => {
  assert.equal(untouchedLeadRule([{ id: "o1", customerId: "c1", name: "Ann", note: "Meta · waiting 2 h" }])[0].subject, "opportunity:o1");
  const r = lowReviewRule([
    { id: "r1", rating: 2, reviewer: "Ann", source: "Google", reviewedAt: new Date(now.getTime() - DAY), customerId: "c" },
    { id: "r2", rating: 3, reviewer: null, source: null, reviewedAt: new Date(now.getTime() - DAY), customerId: null },
    { id: "r3", rating: 5, reviewer: "Bo", source: "Google", reviewedAt: new Date(now.getTime() - DAY), customerId: "c" },
    { id: "r4", rating: 1, reviewer: "Cy", source: "Google", reviewedAt: new Date(now.getTime() - 40 * DAY), customerId: "c" },
  ], now);
  assert.deepEqual(r.map((a) => [a.subject, a.severity]), [["review:r1", "critical"], ["review:r2", "warning"]]);
});

test("reconcile: new and found alerts are saved, missing ones resolve, dismissed stay, rules that didn't run are left alone", () => {
  const f = (rule: string, subject: string) => ({ rule, subject, severity: "warning" as const, title: "t", detail: "d", link: null });
  const existing = [
    { id: "1", rule: "invoice_past_due", subject: "invoice:a", status: "open" },     // found again
    { id: "2", rule: "invoice_past_due", subject: "invoice:b", status: "open" },     // paid since: resolves
    { id: "3", rule: "invoice_past_due", subject: "invoice:c", status: "dismissed" }, // still late, stays dismissed
    { id: "4", rule: "low_review", subject: "review:x", status: "open" },            // rule didn't run: untouched
    { id: "5", rule: "invoice_past_due", subject: "invoice:d", status: "resolved" },  // late again: reopens
  ];
  const { upsert, resolve } = reconcile(existing, [f("invoice_past_due", "invoice:a"), f("invoice_past_due", "invoice:c"), f("invoice_past_due", "invoice:d"), f("invoice_past_due", "invoice:e")], ["invoice_past_due"]);
  assert.deepEqual(resolve, ["2"]);
  assert.deepEqual(upsert.map((u) => [u.subject, u.reopen]), [["invoice:a", false], ["invoice:c", false], ["invoice:d", true], ["invoice:e", false]]);
});

test("targets by month: next month can be set without touching this one, and carries on until changed", () => {
  const base = [{ key: "revenue_month", userId: "", value: 200_000 }, { key: "revenue_month", userId: "a", value: 50_000 }];
  const jan = [{ month: "2027-01", key: "revenue_month", userId: "a", value: 80_000 }];
  const rep = (month: string, rows: Parameters<typeof targetsForMonth>[1]) => targetsForMonth(base, rows, month).find((t) => t.userId === "a")?.value ?? null;
  assert.equal(rep("2026-12", jan), 50_000);
  assert.equal(rep("2027-01", jan), 80_000);
  assert.equal(rep("2027-03", jan), 80_000, "carries over");
  assert.equal(rep("2027-03", [{ month: "2027-02", key: "revenue_month", userId: "a", value: null }, ...jan]), null, "cleared from February on");
  assert.equal(rep("2027-01", [{ month: "2027-02", key: "revenue_month", userId: "a", value: null }, ...jan]), 80_000);
  assert.equal(targetsForMonth(base, jan, "2027-01").find((t) => t.userId === "")?.value, 200_000, "company target untouched");
});

test("targets by month: months follow Arizona time and cross the year", () => {
  assert.equal(azMonth(new Date("2027-01-01T06:59:00Z")), "2026-12");
  assert.equal(azMonth(new Date("2027-01-01T07:00:00Z")), "2027-01");
  assert.deepEqual(settableMonths(new Date("2026-12-30T17:00:00Z")), ["2026-12", "2027-01", "2027-02"]);
  assert.equal(monthLabel("2027-01"), "January 2027");
});
