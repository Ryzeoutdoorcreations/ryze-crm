// Synced ad spend in reports: month coverage, LSA averages and credits, per-lead cost (src/lib/ad-spend-core.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASIS_LABEL, campaignMatches, leadCost, lsaMonth, monthCovered } from "../src/lib/ad-spend-core";

test("a month uses Google's numbers only once it is synced from its 1st", () => {
  assert.equal(monthCovered("2026-11-17", "2026-12"), true);
  assert.equal(monthCovered("2026-11-17", "2026-11"), false);
  assert.equal(monthCovered("2026-11-01", "2026-11"), true);
  assert.equal(monthCovered(null, "2026-12"), false);
});

test("LSA average = spend ÷ charged leads; credits are an estimate and never reduce spend", () => {
  const m = lsaMonth(175, [{ charged: true, creditState: null }, { charged: true, creditState: "CREDITED" }, { charged: false, creditState: null }]);
  assert.deepEqual(m, { cost: 175, charged: 2, credited: 1, avg: 87.5, estCredits: 87.5 });
  assert.equal(m.cost, 175, "Google's spend stays exactly as reported");
  assert.equal("net" in m, false, "no 'after credits' spend is produced");
  assert.equal(lsaMonth(100, []).avg, null);
  assert.equal(lsaMonth(0, [{ charged: true, creditState: "CREDITED" }]).estCredits, 0);
  // Pending review isn't a credit.
  assert.equal(lsaMonth(90, [{ charged: true, creditState: "PENDING" }, { charged: true, creditState: null }]).estCredits, 0);
});

test("lead cost: LSA is always the month's average, never a per-lead price", () => {
  assert.deepEqual(leadCost({ lsa: { charged: true, creditState: null }, lsaAvg: 87.5, sourceAvg: 40 }), { cost: 87.5, basis: "lsa_avg" });
  assert.deepEqual(leadCost({ lsa: { charged: true, creditState: "CREDITED" }, lsaAvg: 87.5 }), { cost: 0, basis: "lsa_credited" });
  assert.deepEqual(leadCost({ lsa: { charged: false, creditState: null }, lsaAvg: 87.5 }), { cost: 0, basis: "lsa_not_charged" });
  // LSA lead in a month with no synced average falls back to the source's average.
  assert.deepEqual(leadCost({ lsa: { charged: true, creditState: null }, lsaAvg: null, sourceAvg: 62.5 }), { cost: 62.5, basis: "source_avg" });
  assert.equal(BASIS_LABEL.lsa_avg, "LSA average for the month");
});

test("lead cost: campaign average, then source average, then nothing", () => {
  assert.deepEqual(leadCost({ campaign: { spend: 79.75, leads: 1 }, sourceAvg: 10 }), { cost: 79.75, basis: "campaign_avg" });
  assert.deepEqual(leadCost({ campaign: { spend: 100, leads: 3 } }), { cost: 33.33, basis: "campaign_avg" });
  assert.deepEqual(leadCost({ campaign: { spend: 100, leads: 0 }, sourceAvg: 100 }), { cost: 100, basis: "source_avg" });
  assert.deepEqual(leadCost({}), { cost: null, basis: "none" });
});

test("campaign names match loosely, including 'campaign / ad' text from GoHighLevel", () => {
  assert.equal(campaignMatches("Search - Turf", "search turf"), true);
  assert.equal(campaignMatches("Search - Turf / ad 3", "Search - Turf"), true);
  assert.equal(campaignMatches("Search - Turfgrass", "Search - Turf"), false);
  assert.equal(campaignMatches(null, "Search - Turf"), false);
});
