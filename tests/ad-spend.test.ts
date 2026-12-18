// Synced ad spend in reports: month coverage, LSA averages and credits, per-lead cost (src/lib/ad-spend-core.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addRange, arizonaDay, BASIS_LABEL, googleZoneStatus, floor2, shareSourceSpend, type CostBasis, campaignMatches, completeDays, gapMonths, matchWindowSynced, noRecordLabel, noRecordSpan, isLsaSourceName, leadCost, lsaMonth, matchLsaLeads, monthCovered, UNMATCHED, type DealCandidate, type LsaCandidate } from "../src/lib/ad-spend-core";
import { dayIn, isValidZone, localToUtc, zoneMatchesArizona } from "../src/lib/google-ads-core";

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
  assert.equal(lsaMonth(0, [{ charged: true, creditState: null }]).avg, null, "charged leads but no LSA spend on record: no average, not $0");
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

// ───────────── Boundary cases (David 2026-12-17 re-review) ─────────────
test("1. a pull counts as synced only through yesterday: today is only a few hours in", () => {
  // 3:30 AM AZ pull on Dec 18: window Nov 19 – Dec 18, but only Nov 19 – Dec 17 is complete.
  assert.deepEqual(completeDays({ from: "2026-11-19", to: "2026-12-18" }), { from: "2026-11-19", to: "2026-12-17" });
  assert.equal(completeDays({ from: "2026-12-18", to: "2026-12-18" }), null, "a one-day window has nothing complete yet");
  // The Dec 19 pull fails; on Dec 20 Dec 18 must not count, so December isn't covered.
  const r = addRange([], completeDays({ from: "2026-11-19", to: "2026-12-18" })!);
  assert.equal(monthCovered(r, "2026-12", "2026-12-20"), false);
  assert.equal(monthCovered(r, "2026-12", "2026-12-18"), true, "on Dec 18 itself, through yesterday is enough");
  // A pull on Jan 1 completes December.
  assert.equal(monthCovered(addRange([{ from: "2026-11-01", to: "2026-12-02" }], completeDays({ from: "2026-12-03", to: "2027-01-01" })!), "2026-12", "2027-01-05"), true);
});

test("2. 'Google has no lead' only when the 14 days either side were pulled", () => {
  const ranges = [{ from: "2026-11-18", to: "2026-12-17" }];
  assert.equal(matchWindowSynced(ranges, "2026-11-20", "2026-12-18"), false, "Nov 6-17 never pulled");
  assert.equal(matchWindowSynced(ranges, "2026-12-02", "2026-12-18"), true, "Nov 18 – Dec 16 all pulled");
  assert.equal(matchWindowSynced(ranges, "2026-12-10", "2026-12-18"), true, "after-window capped at yesterday");
  assert.equal(matchWindowSynced([{ from: "2026-11-01", to: "2026-11-30" }, { from: "2026-12-05", to: "2026-12-17" }], "2026-12-10", "2026-12-18"), false, "gap Dec 1-4");
  const { byDeal } = matchLsaLeads([], [deal("O1", "c1", "2026-11-20", "lsa")], (d) => matchWindowSynced(ranges, d.createdAt.toISOString().slice(0, 10), "2026-12-18"));
  assert.deepEqual(byDeal.get("O1"), { status: "none" }, "not claimed as 'no record'; falls back to the typed source average");
});

test("4. a Google LSA deal and a no-source deal near one lead: both uncertain, the lead isn't used", () => {
  const { byLead, byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c1", "2026-12-11", "none")]);
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.noSourceToo });
  assert.deepEqual(byDeal.get("O1"), { status: "uncertain", reason: UNMATCHED.noSourceToo });
  assert.equal(byDeal.get("O2")!.status, "uncertain");
});

test("4b. a Meta deal next to the LSA deal still doesn't block it (its source is known)", () => {
  const { byDeal } = matchLsaLeads([lead("L1", "c1", "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c1", "2026-12-11", "other", "Meta")]);
  assert.deepEqual(byDeal.get("O1"), { status: "matched", leadId: "L1" });
});

test("6. 14 days is counted in Arizona calendar days; 15 days is out, and the wording stays bounded", () => {
  // Dec 1 05:00 AZ lead; deal Dec 15 at 23:59 AZ (14 calendar days, but more than 336 hours): matched.
  const m = matchLsaLeads([{ id: "L1", customerId: "c1", receivedAt: new Date("2026-12-01T12:00:00Z") }],
    [{ id: "O1", customerId: "c1", createdAt: new Date("2026-12-16T06:59:00Z"), source: "lsa" }]);
  assert.deepEqual(m.byDeal.get("O1"), { status: "matched", leadId: "L1" });
  // Deal Dec 16 00:01 AZ: 15 calendar days (only about 343 hours): out.
  const { byDeal } = matchLsaLeads([{ id: "L1", customerId: "c1", receivedAt: new Date("2026-12-01T12:00:00Z") }],
    [{ id: "O1", customerId: "c1", createdAt: new Date("2026-12-16T07:01:00Z"), source: "lsa" }]);
  assert.deepEqual(byDeal.get("O1"), { status: "no_record" });
  assert.doesNotMatch(BASIS_LABEL.lsa_no_record, /within 14 days/, "never an unbounded 14-day claim");
});

test("3. a phone shared by two customers is never tied to either (reason shown)", () => {
  // The nightly sync leaves customerId empty when more than one customer has the number; the report then says why.
  assert.match(UNMATCHED.manyCustomers, /more than one RyzeOS customer/);
  const { byLead } = matchLsaLeads([lead("L1", null, "2026-12-10")], [deal("O1", "c1", "2026-12-10", "lsa"), deal("O2", "c2", "2026-12-10", "lsa")]);
  assert.deepEqual(byLead.get("L1"), { status: "unmatched", reason: UNMATCHED.noCustomer });
});

test("2b. 'no LSA lead' names the exact days checked, and says when later days aren't pulled yet", () => {
  const today = "2026-12-17", ranges = [{ from: "2026-11-01", to: "2026-12-16" }];
  const full = noRecordSpan(ranges, "2026-11-20", today);
  assert.deepEqual(full, { from: "2026-11-06", to: "2026-12-04", partial: false });
  assert.equal(noRecordLabel(full), "Marked Google LSA, but Google has no LSA lead for this customer from Nov 6 to Dec 4, so no cost");
  const part = noRecordSpan(ranges, "2026-12-09", today);
  assert.deepEqual(part, { from: "2026-11-25", to: "2026-12-16", partial: true });
  const label = noRecordLabel(part);
  assert.match(label, /from Nov 25 to Dec 16/); assert.match(label, /aren't pulled yet/); assert.doesNotMatch(label, /within 14 days/);
  assert.equal(noRecordSpan(ranges, "2026-12-17", today), null, "today itself: no claim");
  assert.match(noRecordLabel(null), /weren't all pulled/);
});

test("2c. the named range never holds a gap, today or a future day (exhaustive synthetic check)", () => {
  const days = Array.from({ length: 70 }, (_, i) => addDays("2026-11-01", i)); // Nov 1 – Jan 9
  const gapsets: [string, string][][] = [[], [["2026-11-21", "2026-11-23"]], [["2026-12-01", "2026-12-01"]], [["2026-11-10", "2026-11-12"], ["2026-12-05", "2026-12-08"]]];
  let claims = 0, refused = 0;
  for (const today of ["2026-11-20", "2026-12-10", "2026-12-17", "2026-12-31", "2027-01-05"])
    for (const lastPulled of [addDays(today, -1), addDays(today, -3), today, addDays(today, 5)]) // incl. bad records that reach today / the future
      for (const gaps of gapsets) {
        // Synced = Nov 1 .. lastPulled, minus the gaps.
        let ranges: { from: string; to: string }[] = [];
        for (const d of days) if (d <= lastPulled && !gaps.some(([a, b]) => d >= a && d <= b)) ranges = addRange(ranges, { from: d, to: d });
        const pulled = (d: string) => d <= lastPulled && !gaps.some(([a, b]) => d >= a && d <= b);
        for (const day of days) {
          const span = noRecordSpan(ranges, day, today);
          if (!span) { refused++; continue; }
          claims++;
          for (let d = span.from; d <= span.to; d = addDays(d, 1)) {
            assert.ok(pulled(d), `named day ${d} was not pulled (deal ${day}, today ${today})`);
            assert.ok(d < today, `named day ${d} is today or later (deal ${day}, today ${today})`);
          }
          assert.equal(span.from, addDays(day, -14), "always the full 14 days before");
          assert.equal(span.partial, span.to < addDays(day, 14));
        }
      }
  assert.ok(claims > 100 && refused > 100, `both outcomes exercised (${claims} claims, ${refused} refused)`);
});

test("2d. no LSA lead never means a known $0: the deal gets no cost, not zero", () => {
  const { byDeal } = matchLsaLeads([], [deal("O1", "c1", "2026-12-12", "lsa")], () => true);
  assert.deepEqual(byDeal.get("O1"), { status: "no_record" });
  // $0 only ever comes from a matched lead Google says it didn't charge or credited back.
  assert.equal(leadCost({}).cost, null);
  assert.deepEqual(leadCost({ lsa: { charged: true, creditState: null }, lsaAvg: null }), { cost: null, basis: "lsa_no_avg" });
});

// ───────────── Sharing a source's spend without double counting (David 2026-12-17) ─────────────
type R = { id: string; cost: number | null; basis: CostBasis };
const sumCost = (rows: R[]) => Math.round(rows.reduce((a, r) => a + (r.cost ?? 0), 0) * 100) / 100;

test("mixed: campaign-matched leads keep their campaign share; the others split only what's left", () => {
  // Google Ads $300 this period: campaign A $200 with 2 matched leads ($100 each); 2 other leads share the $100 left.
  const rows: R[] = [
    { id: "a1", ...leadCost({ campaign: { spend: 200, leads: 2 } }) }, { id: "a2", ...leadCost({ campaign: { spend: 200, leads: 2 } }) },
    { id: "o1", cost: null, basis: "none" }, { id: "o2", cost: null, basis: "none" }];
  const out = shareSourceSpend(300, rows);
  assert.deepEqual(out.map((r) => [r.id, r.cost, r.basis]), [["a1", 100, "campaign_avg"], ["a2", 100, "campaign_avg"], ["o1", 50, "source_rest"], ["o2", 50, "source_rest"]]);
  assert.equal(sumCost(out), 300, "adds up to the spend, not $450 as before (2×$100 + 4 leads × $75 source average)");
  assert.match(BASIS_LABEL.source_rest, /left after/);
});

test("no matched leads: the plain source average, as before", () => {
  const out = shareSourceSpend(200, [{ id: "m1", cost: null, basis: "none" }, { id: "m2", cost: null, basis: "none" }]);
  assert.deepEqual(out.map((r) => [r.cost, r.basis]), [[100, "source_avg"], [100, "source_avg"]]);
});

test("campaigns took all the spend: the others get no cost, never $0", () => {
  const out = shareSourceSpend(200, [{ id: "a1", cost: 200, basis: "campaign_avg" }, { id: "o1", cost: null, basis: "none" }]);
  assert.deepEqual(out[1], { id: "o1", cost: null, basis: "source_spent" });
  assert.match(BASIS_LABEL.source_spent, /no cost/);
});

test("LSA: matched leads at the average, uncertain leads hold their share (no cost), the rest split what's left", () => {
  // LSA $175: 1 matched at $43.75, 1 credited ($0), 2 uncertain, 1 not yet checkable ("none").
  const rows: R[] = [{ id: "m", cost: 43.75, basis: "lsa_avg" }, { id: "c", cost: 0, basis: "lsa_credited" },
    { id: "u1", cost: null, basis: "lsa_uncertain" }, { id: "u2", cost: null, basis: "lsa_no_record" }, { id: "n", cost: null, basis: "none" }];
  const out = shareSourceSpend(175, rows);
  // Left $131.25 split over 3 (2 held + 1): $43.75; the held ones stay with no cost.
  assert.deepEqual(out.map((r) => [r.id, r.cost, r.basis]), [["m", 43.75, "lsa_avg"], ["c", 0, "lsa_credited"], ["u1", null, "lsa_uncertain"], ["u2", null, "lsa_no_record"], ["n", 43.75, "source_rest"]]);
  assert.ok(sumCost(out) <= 175);
});

test("rounding is down to the cent, so rows never exceed the spend", () => {
  const camp = leadCost({ campaign: { spend: 100, leads: 3 } });
  assert.deepEqual(camp, { cost: 33.33, basis: "campaign_avg" });
  assert.equal(lsaMonth(100, [{ charged: true, creditState: null }, { charged: true, creditState: null }, { charged: true, creditState: null }]).avg, 33.33);
  assert.equal(floor2(66.666), 66.66);
  // Random mixes: total cost never above the spend.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const total = Math.round(rnd() * 100000) / 100, n = 1 + Math.floor(rnd() * 12);
    const campSpend = Math.round(rnd() * total * 100) / 100, campLeads = Math.floor(rnd() * 4);
    const rows: R[] = Array.from({ length: n }, (_, k) => k < campLeads ? { id: `c${k}`, ...leadCost({ campaign: { spend: campSpend, leads: campLeads } }) }
      : rnd() < 0.2 ? { id: `u${k}`, cost: null, basis: "lsa_uncertain" as CostBasis } : { id: `o${k}`, cost: null, basis: "none" as CostBasis });
    const out = shareSourceSpend(total, rows);
    assert.ok(sumCost(out) <= total + 1e-9, `case ${i}: ${sumCost(out)} > ${total}`);
    assert.ok(!out.some((r) => (r.basis === "source_rest" || r.basis === "source_avg") && !(r.cost! > 0)), "a share is never $0");
  }
});

test("no spend for the source: leads stay with no cost", () => {
  const out = shareSourceSpend(0, [{ id: "o1", cost: null, basis: "none" }]);
  assert.deepEqual(out[0], { id: "o1", cost: null, basis: "none" });
});

// ───────────── Google account time zone vs Arizona report days (David 2026-12-17) ─────────────
test("zone: only a zone confirmed by Google that keeps Arizona's clock for the whole period counts", () => {
  const months = ["2026-11", "2026-12"];
  assert.deepEqual(googleZoneStatus("America/Phoenix", "google", months), { ok: true });
  assert.deepEqual(googleZoneStatus("US/Arizona", "google", months), { ok: true }, "an alias with the same clock");
  assert.deepEqual(googleZoneStatus("America/Hermosillo", "google", months), { ok: true }, "UTC-7 all year, no DST");
  const bad: [string | null, string | undefined, RegExp][] = [[null, "google", /doesn't have/], ["America/Phoenix", undefined, /wasn't confirmed by Google/],
    ["Mars/Base", "google", /isn't a time zone RyzeOS recognises/], ["", "google", /doesn't have/], ["America/Los_Angeles", "google", /doesn't keep Arizona time/],
    ["America/New_York", "google", /doesn't keep Arizona time/], ["Australia/Sydney", "google", /doesn't keep Arizona time/]];
  for (const [tz, from, why] of bad) {
    const z = googleZoneStatus(tz, from, months);
    assert.equal(z.ok, false, String(tz)); assert.match((z as { reason: string }).reason, why);
  }
});

test("zone: Los Angeles keeps Arizona's clock only in summer (DST), and only whole periods inside it pass", () => {
  assert.equal(googleZoneStatus("America/Los_Angeles", "google", ["2026-07"]).ok, true, "July: PDT = Arizona");
  assert.equal(googleZoneStatus("America/Los_Angeles", "google", ["2026-03"]).ok, false, "March: switches on the 8th");
  assert.equal(googleZoneStatus("America/Los_Angeles", "google", ["2026-11"]).ok, false, "November: switches on the 1st");
  assert.equal(googleZoneStatus("America/Los_Angeles", "google", ["2026-10"]).ok, false, "October: the day after the period (Nov 1) is checked too");
  assert.equal(zoneMatchesArizona("America/Los_Angeles", "2026-06-01", "2026-06-30"), true);
  assert.equal(zoneMatchesArizona("America/Los_Angeles", "2026-03-01", "2026-03-31"), false);
  assert.equal(zoneMatchesArizona("America/Denver", "2026-01-01", "2026-01-31"), true, "Denver in winter (MST) = Arizona");
  assert.equal(zoneMatchesArizona("America/Denver", "2026-01-01", "2026-03-31"), false, "until DST starts");
  assert.equal(zoneMatchesArizona("Not/AZone", "2026-01-01", "2026-01-31"), false);
});

test("zone: unknown zones are refused everywhere, never silently UTC or Arizona", () => {
  assert.equal(isValidZone("Not/AZone"), false); assert.equal(isValidZone(""), false); assert.equal(isValidZone(undefined), false);
  assert.throws(() => dayIn(new Date(), "Not/AZone"), /Unknown time zone/);
  assert.throws(() => localToUtc("2026-12-01 10:00:00", "Not/AZone"), /Unknown time zone/);
});

test("DST: Phoenix converts exactly; Arizona calendar days ignore clock changes elsewhere", () => {
  assert.equal(localToUtc("2026-03-08 02:30:00", "America/Phoenix").toISOString(), "2026-03-08T09:30:00.000Z", "no DST in Arizona");
  assert.equal(localToUtc("2026-11-01 01:30:00", "America/Phoenix").toISOString(), "2026-11-01T08:30:00.000Z");
  assert.equal(arizonaDay(new Date("2026-03-08T06:59:00Z")), "2026-03-07");
  assert.equal(arizonaDay(new Date("2026-03-08T07:00:00Z")), "2026-03-08");
  assert.equal(arizonaDay(new Date("2026-11-01T06:59:00Z")), "2026-10-31");
  const m = matchLsaLeads([{ id: "L", customerId: "c", receivedAt: new Date("2026-10-25T19:00:00Z") }], [{ id: "O", customerId: "c", createdAt: new Date("2026-11-08T19:00:00Z"), source: "lsa" }]);
  assert.deepEqual(m.byDeal.get("O"), { status: "matched", leadId: "L" }, "14 Arizona days across the US November clock change");
});

test("period edges: 11:59 PM Arizona on the last day vs 12:01 AM the next day are one calendar day apart", () => {
  assert.equal(arizonaDay(new Date("2026-12-01T06:59:00Z")), "2026-11-30");
  assert.equal(arizonaDay(new Date("2026-12-01T07:01:00Z")), "2026-12-01");
  const m = matchLsaLeads([{ id: "L", customerId: "c", receivedAt: new Date("2026-12-01T07:01:00Z") }], [{ id: "O", customerId: "c", createdAt: new Date("2026-12-01T06:59:00Z"), source: "lsa" }]);
  assert.deepEqual(m.byDeal.get("O"), { status: "matched", leadId: "L" });
});
