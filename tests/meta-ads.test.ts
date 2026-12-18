// Meta ad spend (src/lib/meta-ads-core.ts): requests, parsing, coverage, failures and averages, with fixtures and a mocked
// Graph API only. No network, no real accounts or tokens. Run: npx tsx --test tests/meta-ads.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MAX_PAGES, CHUNKS_AT_ONCE, accountRequest, accountsRequest, accountTotalsRequest, addRange, cents, checkAccountDays, gaps, hourlyRequest, insightsRequest, metaErrorMessage,
  metaSyncWindow, money, monthCovered, nextCoverage, nextCursor, normAdAccountId, parseAccountTotals, parseHourly, pullMetaSpend, removeWindow, requestPath, requestUrl, strictDollars, type HourRow,
  scrubSecrets, shareMetaSpend, metaZoneStatus, dayIn, matchMetaCampaign, DEFAULT_GRAPH_VERSION, parseGraphVersion, safeHeaderText, versionProblem, type MetaGet, type MetaRequest,
} from "../src/lib/meta-ads-core";

import { hourlyGraph, kindOf } from "./meta-hourly-fake";

const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", "meta-ads", `${name}.json`), "utf8"));
const NOW = new Date("2026-12-18T01:00:00Z"); // 2026-12-17 6 PM in Phoenix

test("ad account ids: act_ prefix and digits only", () => {
  assert.equal(normAdAccountId("act_1111111111"), "1111111111");
  assert.equal(normAdAccountId(" 1111111111 "), "1111111111");
  assert.equal(normAdAccountId("act_12ab"), "");
  assert.equal(normAdAccountId(""), "");
  assert.equal(normAdAccountId("1/../me"), "");
});

test("only three read paths are ever requested, always GET-shaped, token never in the URL", () => {
  for (const r of [accountsRequest(), accountRequest("1111111111"), insightsRequest("1111111111", "2026-11-18", "2026-12-16")]) assert.equal(requestPath(r.path), r.path);
  for (const bad of ["act_1111111111/campaigns", "act_1111111111/ads", "me", "1111111111/insights", "act_1/insights", "me/adaccounts/../x"]) assert.throws(() => requestPath(bad));
  const url = requestUrl("https://graph.facebook.com/v27.0", insightsRequest("1111111111", "2026-11-18", "2026-12-16"));
  assert.match(url, /^https:\/\/graph\.facebook\.com\/v27\.0\/act_1111111111\/insights\?/);
  assert.doesNotMatch(url, /access_token/);
  assert.throws(() => requestUrl("https://graph.facebook.com/v27.0", { path: "me/adaccounts", params: { access_token: "x" } }));
});

test("insights request: campaign level, one row per day, dates checked", () => {
  const r = insightsRequest("act_1111111111", "2026-11-18", "2026-12-16");
  assert.equal(r.params.level, "campaign");
  assert.equal(r.params.time_increment, "1");
  assert.deepEqual(JSON.parse(r.params.time_range), { since: "2026-11-18", until: "2026-12-16" });
  assert.throws(() => insightsRequest("1111111111", "2026-11-18' OR 1", "2026-12-16"));
  assert.throws(() => insightsRequest("1111111111", "2026-12-16", "2026-11-18"));
  assert.throws(() => insightsRequest("", "2026-11-18", "2026-12-16"));
});

test("window: last 30 whole days ending yesterday in the account's time zone (today never counts)", () => {
  assert.deepEqual(metaSyncWindow(NOW, "America/Phoenix"), { from: "2026-11-17", to: "2026-12-16" });
  // Same moment is already Dec 18 in UTC.
  assert.deepEqual(metaSyncWindow(NOW, "UTC"), { from: "2026-11-18", to: "2026-12-17" });
  // An unknown zone is refused (one rule, as Google's since c780a86), never quietly treated as UTC.
  assert.throws(() => metaSyncWindow(NOW, "Not/AZone"), /Unknown time zone/);
  assert.throws(() => metaSyncWindow(NOW, ""), /Unknown time zone/);
});

test("pull: picked account, every page, hourly figures placed on Arizona days, mocked Graph only", async () => {
  const g = hourlyGraph({ others: [{ id: "2222222222", tz: "America/Phoenix" }] });
  const pull = await pullMetaSpend(g.get, "1111111111", NOW);
  assert.equal(pull.account.name, "Test Account A");
  assert.deepEqual([pull.from, pull.to], ["2026-11-17", "2026-12-16"], "the last 30 whole ARIZONA days");
  assert.deepEqual([pull.pulledFrom, pull.pulledTo], ["2026-11-16", "2026-12-16"], "one extra ad-account day before; none after (Dec 17 isn't over in Los Angeles)");
  assert.equal(pull.dayBasis, "arizona-hourly");
  assert.equal(pull.pages, 12, "31 account days in 4 chunks × (daily totals + account hours + campaign hours)");
  assert.equal(pull.checks.filter((c) => c.status === "confirmed").length, 30);
  assert.ok(pull.rows.every((r) => r.cost === 24), "$1 an hour → $24 per Arizona day");
  assert.ok(g.calls.every((c) => !("access_token" in c.params)));
  assert.ok(g.calls.every((c) => !c.path.includes("2222222222")), "never touches an account that wasn't picked");
});

test("account selection is explicit: none picked, or not visible to the token → nothing read, no fallback", async () => {
  const g = hourlyGraph({});
  await assert.rejects(pullMetaSpend(g.get, "", NOW), /Pick which Meta ad account/);
  assert.equal(g.calls.length, 0);
  await assert.rejects(pullMetaSpend(g.get, "3333333333", NOW), /can't see ad account 3333333333/);
  assert.ok(g.calls.every((c) => c.path === "me/adaccounts"), "only listed accounts; no spend read for any other account");
});

test("account in another currency is refused (no conversion guessed)", async () => {
  await assert.rejects(pullMetaSpend(hourlyGraph({ account: { id: "1111111111", currency: "EUR" } }).get, "1111111111", NOW), /EUR/);
});

test("failures: expired token, missing permission, rate limit, server error, a failed second page", async () => {
  const fail = (match: (r: MetaRequest) => boolean, status: number, body: unknown) => hourlyGraph({ pageSize: 5, override: (r) => (match(r) ? { status, body } : undefined) }).get;
  const insights = (r: MetaRequest) => r.path.endsWith("/insights");
  await assert.rejects(pullMetaSpend(fail((r) => r.path === "me/adaccounts", 400, fx("error-token")), "1111111111", NOW), /expired, revoked or wrong/);
  await assert.rejects(pullMetaSpend(fail(insights, 403, fx("error-permission")), "1111111111", NOW), /view performance/);
  await assert.rejects(pullMetaSpend(fail(insights, 400, fx("error-rate")), "1111111111", NOW), /too often/);
  for (const kind of ["daily", "account-hourly", "campaign-hourly"])
    await assert.rejects(pullMetaSpend(fail((r) => insights(r) && kindOf(r) === kind && r.params.after === "p1", 500, {}), "1111111111", NOW), /servers/, `second page of ${kind}`);
});

test("paging that never ends, or repeats, stops and saves nothing", async () => {
  let n = 0;
  const endless = hourlyGraph({ override: (r) => (r.path.endsWith("/insights") ? { status: 200, body: { data: [], paging: { next: "x", cursors: { after: `c${n++}` } } } } : undefined) });
  await assert.rejects(pullMetaSpend(endless.get, "1111111111", NOW), /kept sending more pages/);
  assert.ok(endless.calls.filter((c) => c.path.endsWith("/insights")).length <= MAX_PAGES * CHUNKS_AT_ONCE, "stops within the page cap of each chunk running");
  const repeat = hourlyGraph({ override: (r) => (r.path.endsWith("/insights") ? { status: 200, body: { data: [], paging: { next: "x", cursors: { after: "same" } } } } : undefined) });
  await assert.rejects(pullMetaSpend(repeat.get, "1111111111", NOW), /same page twice/);
});

test("error text never carries a token", () => {
  const m = metaErrorMessage(400, fx("error-token"));
  assert.doesNotMatch(m, /EAA/);
  assert.equal(scrubSecrets("x access_token=EAAabc123456789012 y"), "x access_token=[hidden] y");
  assert.equal(scrubSecrets("Authorization: Bearer EAAabcdefghijk12345"), "Authorization: Bearer [hidden]");
  assert.doesNotMatch(metaErrorMessage(400, { error: { code: 100, message: "bad EAAZZZZZZZZZZZZZZZZ" } }), /EAAZ/);
});

test("coverage: ranges merge; a month counts only when every day (to yesterday) is synced", () => {
  let r = addRange([], { from: "2026-11-17", to: "2026-12-16" });
  r = addRange(r, { from: "2026-11-01", to: "2026-11-16" });
  assert.deepEqual(r, [{ from: "2026-11-01", to: "2026-12-16" }]);
  assert.equal(monthCovered(r, "2026-11", "2026-12-17"), true);
  assert.equal(monthCovered(r, "2026-12", "2026-12-17"), true, "December up to yesterday");
  assert.equal(monthCovered(r, "2026-12", "2026-12-18"), false, "Dec 17 not synced yet");
  assert.equal(monthCovered(r, "2026-10", "2026-12-17"), false);
  assert.equal(monthCovered(r, "2027-01", "2026-12-17"), false, "future month");
  const holey = addRange(addRange([], { from: "2026-11-01", to: "2026-11-10" }), { from: "2026-11-12", to: "2026-11-30" });
  assert.equal(holey.length, 2);
  assert.equal(monthCovered(holey, "2026-11", "2026-12-17"), false, "one missing day → typed spend for the month");
  assert.deepEqual(gaps(holey, { from: "2026-11-01", to: "2026-12-02" }), [{ from: "2026-11-11", to: "2026-11-11" }, { from: "2026-12-01", to: "2026-12-02" }]);
  assert.deepEqual(addRange(holey, { from: "2026-12-05", to: "2026-12-01" }), holey, "bad range ignored");
});

test("daily request: time_increment=1 with time_range (singular); never time_ranges or date_preset, which would change the slicing", () => {
  const r = insightsRequest("1111111111", "2026-11-17", "2026-12-16");
  assert.equal(r.params.time_increment, "1");
  assert.ok("time_range" in r.params);
  assert.ok(!("time_ranges" in r.params), "time_ranges would make Meta ignore time_increment");
  assert.ok(!("date_preset" in r.params));
  assert.ok(!("breakdowns" in r.params), "the daily account total has no breakdown");
  const q = new URL(requestUrl("https://graph.facebook.com/v27.0", r)).searchParams;
  assert.equal(q.get("time_increment"), "1");
  assert.equal(q.get("time_range"), '{"since":"2026-11-17","until":"2026-12-16"}');
  assert.equal(q.get("time_ranges"), null);
  for (const level of ["campaign", "account"] as const) {
    const h = hourlyRequest("1111111111", "2026-11-17", "2026-11-24", level);
    assert.equal(h.params.breakdowns, "hourly_stats_aggregated_by_advertiser_time_zone");
    assert.equal(h.params.level, level); assert.equal(h.params.time_increment, "1");
    assert.ok(!("time_ranges" in h.params) && !("date_preset" in h.params));
  }
});

test("replies that aren't one day are refused, so nothing is saved: all_days (Meta's default) and 7-day slices", async () => {
  const w = { from: "2026-11-17", to: "2026-12-16" };
  const row = (start: string, stop: string) => ({ data: [{ campaign_id: "c1", spend: "1.00", date_start: start, date_stop: stop, hourly_stats_aggregated_by_advertiser_time_zone: "05:00:00 - 05:59:59" }] });
  assert.throws(() => parseHourly(row("2026-11-17", "2026-12-16"), w, "USD", "campaign"), /single day/);
  assert.throws(() => parseHourly(row("2026-12-01", "2026-12-07"), w, "USD", "campaign"), /single day/);
  assert.throws(() => parseAccountTotals(fx("insights-all-days"), w, "USD"), /single day/);
  const g = hourlyGraph({ mutate: (k, rows) => (k === "campaign-hourly" ? rows.map((r) => ({ ...r, date_stop: "2026-12-16" })) : rows) });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /single day/);
});

test("hourly rows: hour labels, campaigns, exact cents and the account currency are all checked", () => {
  const w = { from: "2026-11-30", to: "2026-12-01" };
  const r = (x: Record<string, unknown>) => ({ data: [{ campaign_id: "c1", campaign_name: "Turf", spend: "1.25", date_start: "2026-12-01", date_stop: "2026-12-01", account_currency: "USD", hourly_stats_aggregated_by_advertiser_time_zone: "23:00:00 - 23:59:59", ...x }] });
  assert.deepEqual(parseHourly(r({}), w, "USD", "campaign").map((h) => [h.day, h.hour, h.campaignId, h.cents]), [["2026-12-01", 23, "c1", 125]]);
  assert.equal(parseHourly(r({ spend: "7" }), w, "USD", "campaign")[0].cents, 700, "whole dollars");
  for (const bad of ["24:00:00 - 24:59:59", "01:00:00 - 02:59:59", "1:00:00 - 1:59:59", "01:30:00 - 01:59:59", "", undefined, 5])
    assert.throws(() => parseHourly(r({ hourly_stats_aggregated_by_advertiser_time_zone: bad }), w, "USD", "campaign"), /clear hour/, String(bad));
  for (const bad of ["1.234", "1e3", "-1", "", null, undefined, "1,00"]) assert.throws(() => parseHourly(r({ spend: bad }), w, "USD", "campaign"), /dollars and cents/, String(bad));
  assert.throws(() => parseHourly(r({ campaign_id: undefined }), w, "USD", "campaign"), /no campaign/);
  assert.throws(() => parseHourly(r({ account_currency: "EUR" }), w, "USD", "campaign"), /EUR/);
  assert.throws(() => parseHourly(r({ date_start: "2026-12-02", date_stop: "2026-12-02" }), w, "USD", "campaign"), /outside the days/);
  assert.throws(() => parseHourly({}, w, "USD", "account"), /no data list/);
  assert.equal(parseHourly(r({ campaign_id: undefined }), w, "USD", "account")[0].campaignId, null, "account level needs no campaign");
});

test("Meta's 'too much data' error (100 / 1487534) is explained and saves nothing", async () => {
  assert.match(metaErrorMessage(400, fx("error-too-much-data")), /too much data/);
  const g = hourlyGraph({ override: (r) => (r.path.endsWith("/insights") && kindOf(r) === "campaign-hourly" ? { status: 400, body: fx("error-too-much-data") } : undefined) });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /too much data/);
});

// ───────────── re-review fixes (2026-12-18) ─────────────

test("paging: 'there is a next page' with no cursor is an error, never a silent last page", async () => {
  assert.equal(nextCursor({ paging: { cursors: { after: "z" } } }), null, "no paging.next = last page");
  assert.equal(nextCursor({ paging: { next: "x", cursors: { after: "z" } } }), "z");
  assert.throws(() => nextCursor({ paging: { next: "x" } }), /no way to ask for it/);
  assert.throws(() => nextCursor({ paging: { next: "x", cursors: { after: "" } } }), /no way to ask for it/);
  for (const kind of ["daily", "account-hourly", "campaign-hourly"]) {
    const g = hourlyGraph({ override: (r) => (r.path.endsWith("/insights") && kindOf(r) === kind ? { status: 200, body: { data: [], paging: { next: "x" } } } : undefined) });
    await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /no way to ask for it/, kind);
  }
  const accounts = hourlyGraph({ override: (r) => (r.path === "me/adaccounts" ? { status: 200, body: { data: [], paging: { next: "x" } } } : undefined) });
  await assert.rejects(pullMetaSpend(accounts.get, "1111111111", NOW), /no way to ask for it/, "not a misleading 'can't see account'");
});

test("spend amounts: only plain non-negative decimals; missing, null, empty, 1e3, 1,234 and negatives are refused", () => {
  for (const ok of [["12", 12], ["12.3", 12.3], ["12.345", 12.35], [7, 7], ["0", 0], ["0.00", 0]] as const) assert.equal(money(ok[0]), ok[1]);
  for (const bad of [undefined, null, "", " ", "1e3", "1,234.50", "-1", "abc", NaN, Infinity, {}]) assert.equal(money(bad), null, String(bad));
  // The hourly pull is stricter: exact cents only, so sums are exact; a third decimal is refused, never rounded.
  for (const ok of [["12", 1200], ["12.3", 1230], ["12.34", 1234], [7.5, 750], ["0", 0], ["0.00", 0], [" 3.10 ", 310]] as const) assert.equal(cents(ok[0]), ok[1], String(ok[0]));
  for (const bad of [undefined, null, "", "12.345", "1e3", "1,234.50", "-1", "abc", NaN, Infinity, {}, 1e21]) assert.equal(cents(bad), null, String(bad));
  const w = { from: "2026-11-17", to: "2026-12-16" };
  for (const spend of [undefined, null, ""]) assert.throws(() => parseAccountTotals({ data: [{ spend, date_start: "2026-12-01", date_stop: "2026-12-01" }] }, w, "USD", strictDollars), /no spend amount/);
  assert.throws(() => parseAccountTotals({ data: [{ spend: "1.005", date_start: "2026-12-01", date_stop: "2026-12-01" }] }, w, "USD", strictDollars), /no spend amount/);
});

test("account days count only when the hours add up to Meta's daily total and the campaigns to the account, hour by hour", () => {
  const h = (day: string, hour: number, c: number, campaignId: string | null = null): HourRow => ({ day, hour, campaignId, campaignName: null, channel: null, cents: c, clicks: 0, impressions: 0 });
  const acct = [h("2026-12-01", 9, 1000), h("2026-12-01", 23, 550), h("2026-12-03", 9, 1000), h("2026-12-05", 9, 700)];
  const camp = [h("2026-12-01", 9, 600, "c1"), h("2026-12-01", 9, 400, "c2"), h("2026-12-01", 23, 550, "c1"), h("2026-12-03", 9, 900, "c1"), h("2026-12-05", 9, 700, "c1")];
  const totals = new Map([["2026-12-01", 1550], ["2026-12-02", 0], ["2026-12-03", 1000], ["2026-12-05", 701]]);
  const checks = checkAccountDays(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"], acct, camp, totals);
  assert.deepEqual(checks.map((c) => [c.day, c.status, c.badHours]), [
    ["2026-12-01", "confirmed", []],
    ["2026-12-02", "confirmed", []],   // Meta said $0 for the day (explicit row) and sent no hours
    ["2026-12-03", "mismatch", [9]],   // a campaign missing from the 9 AM hour
    ["2026-12-04", "no_total", []],    // nothing at all from Meta: never assumed $0
    ["2026-12-05", "mismatch", []],    // the hours add up to $7.00, the day's total says $7.01
  ]);
  // A repeated hour makes only its day a mismatch (counted once, never twice); other days still check out.
  const dupA = checkAccountDays(["2026-12-01", "2026-12-05"], [...acct, acct[0]], camp, new Map([...totals, ["2026-12-05", 700]]));
  assert.deepEqual(dupA.map((c) => [c.day, c.status, c.badHours, c.hourlySum]), [["2026-12-01", "mismatch", [9], 15.5], ["2026-12-05", "confirmed", [], 7]]);
  const dupC = checkAccountDays(["2026-12-01"], acct, [...camp, camp[0]], totals);
  assert.deepEqual(dupC.map((c) => [c.status, c.badHours, c.campaignSum]), [["mismatch", [9], 15.5]]);
  // Spend in an hour that can't be put on one Arizona day → that day is a mismatch.
  assert.deepEqual(checkAccountDays(["2026-12-01"], acct, camp, totals, new Set(["2026-12-01|23"])).map((c) => [c.status, c.badHours]), [["mismatch", [23]]]);
  const w = { from: "2026-12-01", to: "2026-12-04" };
  assert.throws(() => parseAccountTotals({ data: [{ spend: "1", date_start: "2026-12-01", date_stop: "2026-12-01" }, { spend: "1", date_start: "2026-12-01", date_stop: "2026-12-01" }] }, w, "USD"), /twice/);
  assert.throws(() => parseAccountTotals({ data: [{ spend: "1", date_start: "2026-12-01", date_stop: "2026-12-07" }] }, w, "USD"), /single day/);
  assert.throws(() => parseAccountTotals({ data: [{ date_start: "2026-12-01", date_stop: "2026-12-01" }] }, w, "USD"), /no spend amount/);
});

test("account-total request: same daily slicing (time_increment=1 + time_range), account level, spend only", () => {
  const r = accountTotalsRequest("1111111111", "2026-11-17", "2026-12-16");
  assert.equal(r.params.level, "account"); assert.equal(r.params.time_increment, "1");
  assert.ok("time_range" in r.params && !("time_ranges" in r.params) && !("date_preset" in r.params));
  assert.equal(r.path, "act_1111111111/insights");
});

test("empty replies: nothing from Meta → nothing confirmed; explicit $0 daily totals → confirmed $0 days", async () => {
  const empty = await pullMetaSpend(hourlyGraph({ spend: () => 0 }).get, "1111111111", NOW);
  assert.equal(empty.checks.filter((c) => c.status === "confirmed").length, 0);
  assert.ok(empty.checks.every((c) => c.status === "no_total"));
  assert.equal(empty.rows.length, 0);
  const z = await pullMetaSpend(hourlyGraph({ spend: () => 0, zeroDays: "explicit" }).get, "1111111111", NOW);
  assert.equal(z.checks.filter((c) => c.status === "confirmed").length, 30);
  assert.ok(z.checks.every((c) => c.accountTotal === 0));
});

test("coverage after a pull = old coverage outside the window + exactly the days confirmed now (earlier coverage can be taken back)", () => {
  const old = [{ from: "2026-10-01", to: "2026-12-10" }];
  const w = { from: "2026-12-01", to: "2026-12-05" };
  assert.deepEqual(removeWindow(old, w), [{ from: "2026-10-01", to: "2026-11-30" }, { from: "2026-12-06", to: "2026-12-10" }]);
  const checks = [["2026-12-01", "confirmed"], ["2026-12-02", "confirmed"], ["2026-12-03", "mismatch"], ["2026-12-04", "confirmed"], ["2026-12-05", "no_total"]]
    .map(([day, status]) => ({ day, status: status as "confirmed" | "mismatch" | "no_total", accountTotal: null, campaignSum: 0 }));
  assert.deepEqual(nextCoverage(old, w, checks), [{ from: "2026-10-01", to: "2026-12-02" }, { from: "2026-12-04", to: "2026-12-04" }, { from: "2026-12-06", to: "2026-12-10" }]);
  assert.equal(monthCovered(nextCoverage(old, w, checks), "2026-12", "2026-12-11"), false, "December falls back to typed spend");
});

test("Meta lead shares add up to the spend, never more, and are labelled as averages", () => {
  const total = (m: Map<string, { cost: number | null }>) => Math.round([...m.values()].reduce((a, v) => a + (v.cost ?? 0), 0) * 100) / 100;
  // The re-review case: all $240 in one campaign with 2 matched leads, plus 1 unmatched lead.
  const a = shareMetaSpend({ sourceSpend: 240, leads: [
    { id: "mia", campaign: { key: "dec|Turf", month: "2026-12", spend: 240 } }, { id: "max", campaign: { key: "dec|Turf", month: "2026-12", spend: 240 } }, { id: "moe", campaign: null }] });
  assert.deepEqual([a.get("mia")!.cost, a.get("max")!.cost, a.get("moe")!.cost], [120, 120, null]);
  assert.equal(a.get("moe")!.basis, "none");
  assert.equal(total(a), 240);
  // Campaign spend 160 for 2 leads; 80 left for the 1 other lead.
  const b = shareMetaSpend({ sourceSpend: 240, leads: [
    { id: "1", campaign: { key: "k", month: "2026-12", spend: 160 } }, { id: "2", campaign: { key: "k", month: "2026-12", spend: 160 } }, { id: "3", campaign: null }] });
  assert.deepEqual([b.get("1")!.cost, b.get("2")!.cost, b.get("3")!.cost], [80, 80, 80]);
  assert.equal(total(b), 240);
  for (const v of [...a.values(), ...b.values()].filter((x) => x.cost !== null)) { assert.match(v.label, /^Average/); assert.match(v.label, /Not this lead's own price/); }
  assert.match(a.get("mia")!.label, /report's days of 2026-12/);
  // Campaign spend with no matched lead stays in "what's left".
  const c = shareMetaSpend({ sourceSpend: 100, leads: [{ id: "x", campaign: null }, { id: "y", campaign: null }] });
  assert.equal(total(c), 100);
  assert.equal(shareMetaSpend({ sourceSpend: 0, leads: [{ id: "z", campaign: null }] }).get("z")!.cost, null);
  // Rounded DOWN to the cent (as the reporting code does): $100 over 3 is $33.33 each, never $33.34; a cent over 3 leads is no cost, never $0.
  const d = shareMetaSpend({ sourceSpend: 100, leads: [{ id: "p", campaign: { key: "k", month: "2026-12", spend: 100 } }, { id: "q", campaign: { key: "k", month: "2026-12", spend: 100 } }, { id: "r", campaign: { key: "k", month: "2026-12", spend: 100 } }] });
  assert.deepEqual([...d.values()].map((v) => v.cost), [33.33, 33.33, 33.33]);
  const e = shareMetaSpend({ sourceSpend: 10.01, leads: [{ id: "c1", campaign: { key: "k", month: "2026-12", spend: 10 } }, { id: "n1", campaign: null }, { id: "n2", campaign: null }, { id: "n3", campaign: null }] });
  assert.deepEqual(["n1", "n2", "n3"].map((id) => [e.get(id)!.cost, e.get(id)!.basis]), [[null, "none"], [null, "none"], [null, "none"]]);
  // Random mixes: shares never add up to more than the spend and are never $0.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const spend = Math.round(rnd() * 100000) / 100, camp = Math.round(rnd() * spend * 100) / 100;
    const leads = Array.from({ length: 1 + Math.floor(rnd() * 9) }, (_, j) => ({ id: String(j), campaign: rnd() < 0.5 ? { key: "k", month: "2026-12", spend: camp } : null }));
    const m = shareMetaSpend({ sourceSpend: spend, leads });
    assert.ok(total(m) <= spend + 1e-9, `sum ${total(m)} > ${spend}`);
    for (const v of m.values()) assert.ok(v.cost === null || v.cost > 0);
  }
});

test("masking: the real token is hidden whatever its format; token-shaped text is hidden too", () => {
  const real = "zzRealTokenInOddFormat_123456";
  assert.equal(scrubSecrets(`Invalid token ${real} given`, [real]), "Invalid token [hidden] given");
  assert.equal(scrubSecrets(`x ${real} y`), `x ${real} y`, "without the real value, an unusual format is NOT recognised (documented limit)");
  assert.equal(scrubSecrets("short abc", ["abc"]), "short abc", "very short values aren't treated as secrets");
});

// ---- API version (v27.0 default, strict override, version headers) ----

test("version: default v27.0; an override must be exactly v<NN>.0 and not older than v27.0", () => {
  assert.equal(DEFAULT_GRAPH_VERSION, "v27.0");
  for (const v of [undefined, null, "", "   "]) assert.deepEqual(parseGraphVersion(v), { ok: true, version: "v27.0" });
  assert.deepEqual(parseGraphVersion("v27.0"), { ok: true, version: "v27.0" });
  assert.deepEqual(parseGraphVersion(" v28.0 "), { ok: true, version: "v28.0" }, "outer spaces trimmed");
  assert.deepEqual(parseGraphVersion("v27.0\n"), { ok: true, version: "v27.0" }, "a pasted trailing newline is trimmed like other env values");
  for (const bad of ["v26.0", "v25.0", "v9.0", "27.0", "v27", "v27.1", "V27.0", "v27.0/", "v27.0/../me", "../v27.0", "v27.0?x=1", "v 27.0", "v27 .0", "latest", "v100.0", "v027.0", "v27\n.0", "v27.0\u0000", "https://graph.facebook.com/v27.0"]) {
    const r = parseGraphVersion(bad);
    assert.equal(r.ok, false, `refused: ${JSON.stringify(bad)}`);
  }
  const old = parseGraphVersion("v26.0");
  assert.ok(!old.ok && /older than v27\.0/.test(old.error));
});

test("version headers: cleaned (no control characters), token masked, 200 characters at most", () => {
  const TOKEN = "EAAFakeTokenForTests0123456789abcdefABCDEF";
  assert.equal(safeHeaderText("v27.0"), "v27.0");
  assert.equal(safeHeaderText(null), "");
  assert.equal(safeHeaderText("line1\r\nline2\u0000x"), "line1 line2 x");
  const w = safeHeaderText(`upgraded; token ${TOKEN} here`, [TOKEN]);
  assert.ok(!w.includes(TOKEN) && !w.includes("EAAFake"), w);
  assert.equal(safeHeaderText("x".repeat(500)).length, 200);
});

test("versionProblem: a warning, or an answer on another version, makes the reply unusable; no header is fine", () => {
  assert.equal(versionProblem({ status: 200, body: {}, requested: "v27.0" }), null, "Meta didn't say: not treated as a problem");
  assert.equal(versionProblem({ status: 200, body: {}, requested: "v27.0", served: "v27.0" }), null);
  assert.match(versionProblem({ status: 200, body: {}, requested: "v27.0", served: "v28.0" }) ?? "", /answered on v28\.0 instead of v27\.0/);
  assert.match(versionProblem({ status: 200, body: {}, requested: "v27.0", served: "v27.0", warning: "The call was upgraded to v28.0" }) ?? "", /version warning/);
});

test("pull: any reply with a version warning or another served version → whole pull fails, nothing returned", async () => {
  const withHeaders = (match: (req: MetaRequest) => boolean, extra: { served?: string; warning?: string }): MetaGet =>
    hourlyGraph({ pageSize: 100, headers: (req) => ({ requested: "v27.0", served: "v27.0", ...(match(req) ? extra : {}) }) }).get;
  // Baseline: matching served version on every reply works.
  const ok = await pullMetaSpend(withHeaders(() => false, {}), "1111111111", NOW);
  assert.equal(ok.rows.length, 30);
  const ins = (r: MetaRequest) => r.path.endsWith("/insights");
  const cases: [string, (req: MetaRequest) => boolean][] = [
    ["account list", (r) => r.path === "me/adaccounts"],
    ["account", (r) => r.path === "act_1111111111"],
    ["daily account totals", (r) => ins(r) && kindOf(r) === "daily"],
    ["account hours, second page", (r) => ins(r) && kindOf(r) === "account-hourly" && r.params.after === "p1"],
    ["campaign hours, second page", (r) => ins(r) && kindOf(r) === "campaign-hourly" && r.params.after === "p1"],
  ];
  for (const [name, match] of cases) {
    await assert.rejects(pullMetaSpend(withHeaders(match, { warning: "auto-upgraded to v28.0" }), "1111111111", NOW), /version warning/, `warning on ${name}`);
    await assert.rejects(pullMetaSpend(withHeaders(match, { served: "v28.0" }), "1111111111", NOW), /answered on v28\.0/, `other version on ${name}`);
  }
  // Version trouble is checked before the HTTP status, so an error reply with a warning still names the version.
  const g = hourlyGraph({ override: (r) => (r.path === "me/adaccounts" ? { status: 400, body: fx("error-token") } : undefined), headers: () => ({ requested: "v27.0", warning: "deprecated version" }) });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /version warning/);
});

test("paging: an empty page that still has a next link doesn't end the pull; rows on the later page are fetched and kept", async () => {
  // Meta's pagination guide: a page can be empty (privacy/visibility filtering) and still have `next`; only a missing `next` ends the list.
  for (const kind of ["daily", "account-hourly", "campaign-hourly"] as const) {
    const g = hourlyGraph({ override: (r) => (r.path.endsWith("/insights") && kindOf(r) === kind && !r.params.after
      ? { status: 200, body: { data: [], paging: { cursors: { after: "p0" }, next: "https://graph.facebook.com/v27.0/act_1111111111/insights?after=p0" } } } : undefined) });
    const pull = await pullMetaSpend(g.get, "1111111111", NOW);
    const asked = g.calls.filter((c) => c.path.endsWith("/insights") && kindOf(c) === kind).map((c) => c.params.after ?? "first");
    assert.deepEqual(asked.sort(), ["first", "first", "first", "first", "p0", "p0", "p0", "p0"], `${kind}: each of the 4 chunks kept paging past its empty first page`);
    assert.equal(pull.checks.filter((c) => c.status === "confirmed").length, 30, `${kind}: later rows kept, every day confirmed`);
    assert.equal(pull.pages, 16, `${kind}: 4 extra pages`);
  }
});

// ---- Meta ad account time zone vs Arizona report days (same rule as Google's, c780a86) ----

test("zone: Meta figures only when the zone came from a Meta pull, is real, and keeps Arizona time for the whole period", () => {
  const ok = (tz: string | null, from: string | null, months: string[]) => metaZoneStatus(tz, from, months).ok;
  const why = (tz: string | null, from: string | null, months: string[]) => { const r = metaZoneStatus(tz, from, months); return r.ok ? "" : r.reason; };
  assert.equal(ok("America/Phoenix", "meta", ["2026-11", "2026-12"]), true);
  assert.equal(ok("US/Arizona", "meta", ["2026-12"]), true, "alias of Phoenix");
  assert.equal(ok("America/Hermosillo", "meta", ["2026-03", "2026-11"]), true, "another zone on Arizona's clock all year");
  assert.equal(ok("America/Los_Angeles", "meta", ["2026-07"]), true, "LA in July keeps UTC-7");
  assert.equal(ok("America/Los_Angeles", "meta", ["2026-12"]), false, "LA in winter is UTC-8");
  assert.equal(ok("America/Los_Angeles", "meta", ["2026-10", "2026-11"]), false, "period crossing LA's November clock change");
  assert.equal(ok("America/Los_Angeles", "meta", ["2026-03"]), false, "March: LA changes clocks Mar 8");
  assert.equal(ok("America/Denver", "meta", ["2026-12"]), true, "Denver keeps UTC-7 all of December (DST ended Nov 1)");
  assert.equal(ok("America/Denver", "meta", ["2026-11"]), false, "November's check starts Oct 31, still Denver summer time (UTC-6)");
  assert.equal(ok("America/Denver", "meta", ["2026-07"]), false, "Denver summer is UTC-6");
  assert.equal(ok("Australia/Sydney", "meta", ["2026-12"]), false);
  assert.equal(ok("UTC", "meta", ["2026-12"]), false);
  assert.match(why(null, null, ["2026-12"]), /doesn't have the Meta ad account's time zone/);
  assert.match(why("America/Phoenix", null, ["2026-12"]), /wasn't confirmed/, "zone saved before this change, or from the account list only");
  assert.match(why("America/Phoenix", "google", ["2026-12"]), /wasn't confirmed/, "only Meta's own pull counts");
  assert.match(why("Not/AZone", "meta", ["2026-12"]), /isn't a time zone RyzeOS recognises/);
  assert.match(why("America/Los_Angeles", "meta", ["2026-12"]), /doesn't keep Arizona time/);
  assert.equal(ok("America/Phoenix", "meta", []), true, "no months, nothing to check");
});

test("zone: Arizona days around midnight and DST edges; dayIn refuses unknown zones", () => {
  // 11:59 PM and 12:01 AM Arizona on the Nov 30 / Dec 1 edge.
  assert.equal(dayIn(new Date("2026-12-01T06:59:00Z"), "America/Phoenix"), "2026-11-30");
  assert.equal(dayIn(new Date("2026-12-01T07:01:00Z"), "America/Phoenix"), "2026-12-01");
  // Same instants in Los Angeles (UTC-8 in winter) fall an hour earlier: 10:59 PM and 11:01 PM on Nov 30. That is why
  // a non-Arizona account's days can't be used for Arizona reports.
  assert.equal(dayIn(new Date("2026-12-01T07:01:00Z"), "America/Los_Angeles"), "2026-11-30");
  // Phoenix has no DST: the US spring-forward night (Mar 8 2026) is an ordinary day there.
  assert.equal(dayIn(new Date("2026-03-08T09:30:00Z"), "America/Phoenix"), "2026-03-08");
  assert.throws(() => dayIn(new Date(), "Mars/Olympus"), /Unknown time zone/);
});

test("pull refuses a missing, unknown, or not-whole-hour account zone before reading any insights", async () => {
  for (const tz of [null, "", "Not/AZone", "Asia/Kolkata", "America/St_Johns"]) {
    const g = hourlyGraph({ account: { id: "1111111111", tz } });
    await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /time zone/);
    assert.equal(g.calls.filter((c) => c.path.endsWith("/insights")).length, 0, `no insights read for ${JSON.stringify(tz)}`);
  }
});

// ---- Meta campaign names on deals ("Meta · Boundless V2") ----

test("Meta campaign match: a leading 'Meta' is looked past only when exactly one campaign fits", () => {
  const M = "2026-12";
  const c = (name: string, extra: object = {}) => ({ month: M, name, spend: 10, ...extra });
  const name = (r: ReturnType<typeof matchMetaCampaign>) => r.status === "matched" ? r.campaign.name : r.status;
  const one = [c("Boundless V2"), c("Turf leads")];
  // The case from the end-to-end run, and the shapes GoHighLevel sends.
  assert.equal(name(matchMetaCampaign("Meta · Boundless V2", M, one)), "Boundless V2");
  assert.equal(name(matchMetaCampaign("meta/boundless v2", M, one)), "Boundless V2");
  assert.equal(name(matchMetaCampaign("Meta - Boundless V2 / ad 3", M, one)), "Boundless V2", "ad after the campaign");
  assert.equal(name(matchMetaCampaign("META Boundless V2", M, one)), "Boundless V2");
  // Without a prefix it works exactly as before.
  assert.equal(name(matchMetaCampaign("Turf leads", M, one)), "Turf leads");
  assert.equal(name(matchMetaCampaign("Turf leads / ad 2", M, one)), "Turf leads");
  // No match: other words, partial words, only the prefix, empty, another month.
  // The shared rule (campaignMatches) also lets a shortened deal text match the one campaign that begins with it
  // (inherited, unchanged); with two such campaigns it's ambiguous.
  assert.equal(name(matchMetaCampaign("Meta · Boundless", M, one)), "Boundless V2");
  assert.equal(name(matchMetaCampaign("Meta · Boundless", M, [c("Boundless V2"), c("Boundless V3")])), "ambiguous");
  assert.equal(name(matchMetaCampaign("Meta · Boundle", M, one)), "none", "partial words never match");
  assert.equal(name(matchMetaCampaign("Metabolic Boundless V2", M, one)), "none", "'Metabolic' is not the word 'Meta'");
  assert.equal(name(matchMetaCampaign("Meta", M, one)), "none");
  assert.equal(name(matchMetaCampaign(null, M, one)), "none");
  assert.equal(name(matchMetaCampaign("Meta · Boundless V2", "2026-11", one)), "none", "only that month's campaigns");
  // Collisions stay unmatched.
  assert.equal(name(matchMetaCampaign("Meta · Boundless V2", M, [c("Boundless V2"), c("Meta Boundless V2")])), "ambiguous", "as written and without the prefix both fit");
  assert.equal(name(matchMetaCampaign("Meta · Boundless V2", M, [c("Boundless V2"), c("Boundless")])), "ambiguous", "two campaigns are prefixes of it");
  assert.equal(name(matchMetaCampaign("Meta · Boundless V2", M, [c("Boundless V2", { ambiguous: true })])), "ambiguous", "two Meta campaigns share the name");
  assert.equal(name(matchMetaCampaign("Boundless V2", M, [c("Boundless V2"), c("Boundless")])), "ambiguous", "no prefix: Meta deals no longer take the first of several");
  // Only one leading "meta" word is removed.
  assert.equal(name(matchMetaCampaign("Meta Meta Boundless V2", M, [c("Boundless V2")])), "none");
  assert.equal(name(matchMetaCampaign("Meta Meta Boundless V2", M, [c("Meta Boundless V2")])), "Meta Boundless V2");
});

test("Meta campaign match: shares still never add up to more than the spend, whatever matches", () => {
  const M = "2026-12";
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pool = ["Boundless V2", "Boundless", "Turf leads", "Meta Boundless V2", "Pavers"];
  for (let i = 0; i < 1000; i++) {
    const camps = pool.filter(() => rnd() < 0.5).map((name) => ({ month: M, name, spend: Math.round(rnd() * 20000) / 100, ...(rnd() < 0.1 ? { ambiguous: true } : {}) }));
    const campTotal = camps.reduce((a, x) => a + x.spend, 0);
    const sourceSpend = Math.round((campTotal + rnd() * 100) * 100) / 100;
    const leads = Array.from({ length: 1 + Math.floor(rnd() * 8) }, (_, j) => {
      const text = ["Meta · ", "meta/", "", "Meta Meta "][Math.floor(rnd() * 4)] + pool[Math.floor(rnd() * pool.length)];
      const m = matchMetaCampaign(text, M, camps);
      return { id: String(j), campaign: m.status === "matched" ? { key: m.campaign.name, month: M, spend: m.campaign.spend } : null };
    });
    const shares = shareMetaSpend({ sourceSpend, leads });
    const sum = [...shares.values()].reduce((a, v) => a + (v.cost ?? 0), 0);
    assert.ok(sum <= sourceSpend + 1e-9, `sum ${sum} > ${sourceSpend}`);
    for (const v of shares.values()) assert.ok(v.cost === null || v.cost > 0);
  }
});


test("campaign ids are numeric strings (v27): two large ids with the same name stay distinct, never rounded, and stay unmatched", async () => {
  // Past 2^53 these two differ by 1 but become the same JavaScript number, so any numeric handling would merge them.
  const ID1 = "120210000000000001", ID2 = "120210000000000002";
  assert.equal(Number(ID1), Number(ID2), "the trap: as numbers they collide");
  const pull = await pullMetaSpend(hourlyGraph({ campaigns: [{ id: ID1, name: "Boundless V2" }, { id: ID2, name: "Boundless V2" }], spend: (_d, h, c) => (h === 10 ? (c === ID1 ? 600 : 400) : 0) }).get, "1111111111", NOW);
  const day = pull.rows.filter((r) => r.date === "2026-12-01");
  assert.deepEqual(day.map((r) => [r.campaignId, r.cost]), [[ID1, 6], [ID2, 4]], "kept exactly as Meta sent them");
  assert.ok(pull.rows.every((r) => typeof r.campaignId === "string"));
  // The same id twice in one hour is a duplicate: that day is unconfirmed and the hour is counted once.
  const dup = hourlyGraph({ campaigns: [{ id: ID1, name: "Boundless V2" }], spend: (_d, h) => (h === 10 ? 600 : 0), mutate: (k, rows) => (k === "campaign-hourly" && rows.length ? [...rows, rows[0]] : rows) });
  const dp = await pullMetaSpend(dup.get, "1111111111", NOW);
  const dupDay = dp.accountChecks.filter((c) => c.status !== "confirmed");
  assert.equal(dupDay.length, 4, "one duplicated day per chunk");
  assert.ok(dp.rows.every((r) => r.cost === 6), "never counted twice");
  // Reports see two campaigns with one name that month → the deal's campaign is ambiguous, so it stays unmatched.
  const ids = new Set(day.map((r) => r.campaignId));
  const camp = [{ month: "2026-12", name: "Boundless V2", spend: 10, ...(ids.size > 1 ? { ambiguous: true } : {}) }];
  assert.equal(matchMetaCampaign("Meta · Boundless V2", "2026-12", camp).status, "ambiguous");
});
