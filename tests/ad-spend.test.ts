// Synced ad spend in reports: month coverage, LSA averages and credits, per-lead cost (src/lib/ad-spend-core.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRange, BASIS_LABEL, campaignMatches, gapMonths, isLsaSourceName, leadCost, lsaMonth, matchLsaLeads, monthCovered, UNMATCHED, type DealCandidate, type LsaCandidate } from "../src/lib/ad-spend-core";

test("a month uses Google's numbers only when every day of it was synced", () => {
  const today = "2026-12-18";
  const r = [{ from: "2026-11-17", to: "2026-12-17" }];
  assert.equal(monthCovered(r, "2026-12", today), true, "current month: the 1st to yesterday");
  assert.equal(monthCovered(r, "2026-11", today), false, "first month only partly synced");
  assert.equal(monthCovered([{ from: "2026-11-01", to: "2026-11-30" }], "2026-11", today), true);
  assert.equal(monthCovered([{ from: "2026-11-01", to: "2026-11-29" }], "2026-11", today), false, "last day missing");
  assert.equal(monthCovered([{ from: "2026-12-01", to: "2026-12-16" }], "2026-12", today), false, "yesterday not pulled yet");
  assert.equal(monthCovered([], "2026-12", today), false);
  assert.equal(monthCovered(null, "2026-12", today), false);
  assert.equal(monthCovered([{ from: "2026-12-01", to: "2026-12-31" }], "2027-01", today), false, "future month");
  assert.equal(monthCovered([{ from: "2026-02-01", to: "2026-02-28" }], "2026-02", today), true, "28-day February");
});

test("a gap in syncing (failed pull, switched off, disconnected > 30 days) uncovers the month", () => {
  // Two nightly windows with 40 days between them: the gap months use the typed box.
  let r = addRange([], { from: "2026-08-01", to: "2026-08-30" });
  r = addRange(r, { from: "2026-08-02", to: "2026-08-31" });
  assert.deepEqual(r, [{ from: "2026-08-01", to: "2026-08-31" }], "overlapping nightly windows merge");
  r = addRange(r, { from: "2026-10-10", to: "2026-11-08" });
  r = addRange(r, { from: "2026-11-09", to: "2026-12-08" });
  assert.deepEqual(r, [{ from: "2026-08-01", to: "2026-08-31" }, { from: "2026-10-10", to: "2026-12-08" }], "touching windows merge, a gap stays");
  const today = "2026-12-09";
  assert.equal(monthCovered(r, "2026-08", today), true);
  assert.equal(monthCovered(r, "2026-09", today), false, "nothing pulled in September");
  assert.equal(monthCovered(r, "2026-10", today), false, "October 1-9 missing");
  assert.equal(monthCovered(r, "2026-11", today), true);
  assert.equal(monthCovered(r, "2026-12", today), true);
  assert.deepEqual(gapMonths(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], r, today), ["2026-09", "2026-10"]);
  assert.deepEqual(gapMonths(["2026-11"], [{ from: "2026-11-17", to: "2026-12-08" }], today), [], "the month syncing started in isn't a gap");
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
  // A matched LSA lead in a month that isn't fully synced has no average: no cost, rather than borrowing another number.
  assert.deepEqual(leadCost({ lsa: { charged: true, creditState: null }, lsaAvg: null, sourceAvg: 62.5 }), { cost: null, basis: "lsa_no_avg" });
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

// ───────────── LSA lead ↔ deal matching (one-to-one, never guessed) ─────────────
const D = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00Z`);
const lead = (id: string, customerId: string | null, day: string): LsaCandidate => ({ id, customerId, receivedAt: D(day) });
const deal = (id: string, customerId: string, day: string, source: DealCandidate["source"], sourceName: string | null = source === "lsa" ? "Google LSA" : null): DealCandidate =>
  ({ id, customerId, createdAt: D(day, 13), source, sourceName });

test("LSA source names", () => {
  assert.equal(isLsaSourceName("Google LSA"), true);
  assert.equal(isLsaSourceName("Local Services Ads"), true);
  assert.equal(isLsaSourceName("Google Ads"), false);
  assert.equal(isLsaSourceName("Meta"), false);
  assert.equal(isLsaSourceName(null), false);
});

test("one lead, one Google LSA deal: matched both ways", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa")]);
  assert.deepEqual(byLead.get("L1"), { status: "matched", dealId: "O1" });
  assert.deepEqual(byDeal.get("O1"), { status: "matched", leadId: "L1" });
});

test("a lead is never reused: two Google LSA deals for one lead are both uncertain", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c1", "2026-12-12", "lsa")]);
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.manyDeals });
  assert.equal(byDeal.get("O1")!.status, "uncertain");
  assert.equal(byDeal.get("O2")!.status, "uncertain");
});

test("two LSA leads for one deal: uncertain, neither lead is used", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-08"), lead("L2", "c1", "2026-12-11")], [deal("O1", "c1", "2026-12-10", "lsa")]);
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.manyLeads });
  assert.deepEqual(byLead.get("L2"), { status: "unmatched", reason: UNMATCHED.manyLeads });
  assert.deepEqual(byDeal.get("O1"), { status: "uncertain", reason: UNMATCHED.manyLeads });
});

test("a deal from another source never gets LSA cost; the lead is listed with why", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "other", "Meta")]);
  assert.deepEqual(byDeal.get("O1"), { status: "none" }, "costed as Meta, not LSA");
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.otherSource("Meta") });
});

test("a Meta deal next to a Google LSA deal: the LSA deal still matches", () => {
  const { byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c1", "2026-12-11", "other", "Meta")]);
  assert.deepEqual(byDeal.get("O1"), { status: "matched", leadId: "L1" });
  assert.deepEqual(byDeal.get("O2"), { status: "none" });
});

test("a deal with no source and an LSA lead nearby is uncertain, not assumed LSA", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "none")]);
  assert.equal(byDeal.get("O1")!.status, "uncertain");
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.noSource });
});

test("leads with no customer, or no deal within 14 days, are listed with the reason", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", null, "2026-12-10"), lead("L2", "c2", "2026-11-01")], [deal("O2", "c2", "2026-12-10", "lsa")]);
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.noCustomer });
  assert.deepEqual(byLead.get("L2"), { status: "unmatched", reason: UNMATCHED.noDeal });
  assert.deepEqual(byDeal.get("O2"), { status: "no_record" }, "marked Google LSA, nothing in Google's records near it");
});

test("'no record in Google' only when Google's leads for that day were fully pulled", () => {
  const { byDeal } = matchLsaLeads([], [deal("O1", "c1", "2026-12-10", "lsa")], () => false);
  assert.deepEqual(byDeal.get("O1"), { status: "none" }, "day not synced: fall back to the typed source average as before");
});

test("each customer is matched separately", () => {
  const { byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10"), lead("L2", "c2", "2026-12-10")],
    [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c2", "2026-12-11", "lsa")]);
  assert.deepEqual(byDeal.get("O1"), { status: "matched", leadId: "L1" });
  assert.deepEqual(byDeal.get("O2"), { status: "matched", leadId: "L2" });
});
