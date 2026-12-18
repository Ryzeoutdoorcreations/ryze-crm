// Meta ad spend (src/lib/meta-ads-core.ts): requests, parsing, coverage, failures and averages, with fixtures and a mocked
// Graph API only. No network, no real accounts or tokens. Run: npx tsx --test tests/meta-ads.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  META_SOURCE, MAX_PAGES, accountRequest, accountsRequest, accountTotalsRequest, addRange, assertNoDuplicates, confirmDays, gaps, insightsRequest, metaErrorMessage,
  metaSyncWindow, money, monthCovered, nextCoverage, nextCursor, normAdAccountId, parseAccountTotals, parseInsights, pullMetaSpend, removeWindow, requestPath, requestUrl,
  scrubSecrets, shareMetaSpend, metaZoneStatus, dayIn, matchMetaCampaign, DEFAULT_GRAPH_VERSION, parseGraphVersion, safeHeaderText, versionProblem, type MetaGet, type MetaRequest,
} from "../src/lib/meta-ads-core";

const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", "meta-ads", `${name}.json`), "utf8"));
const NOW = new Date("2026-12-18T01:00:00Z"); // 2026-12-17 6 PM in Phoenix

/** A stand-in for the Graph API: answers by path (+ cursor), records every request. */
function mockGraph(routes: Record<string, { status?: number; body: unknown } | ((req: MetaRequest) => { status?: number; body: unknown })>) {
  const calls: MetaRequest[] = [];
  const get: MetaGet = async (req) => {
    calls.push(req);
    // Same path for campaign and account level: "@account" marks the account-level request.
    const path = req.params.level === "account" ? `${req.path}@account` : req.path;
    const key = req.params.after ? `${path}#${req.params.after}` : path;
    const r = routes[key] ?? routes[path];
    if (!r) return { status: 404, body: { error: { message: `no mock for ${key}`, code: 803 } } };
    const v = typeof r === "function" ? r(req) : r;
    return { status: v.status ?? 200, body: v.body };
  };
  return { get, calls };
}
const happyRoutes = () => ({
  "me/adaccounts": { body: fx("accounts") },
  act_1111111111: { body: fx("account-a") },
  "act_1111111111/insights": (req: MetaRequest) => {
    const r = JSON.parse(req.params.time_range);
    // Fixture rows are for Dec 1-2; widen the mock's window check to the asked window.
    assert.ok(r.since <= "2026-12-01" && r.until >= "2026-12-02");
    return { body: fx("insights-page1") };
  },
  "act_1111111111/insights#p2": { body: fx("insights-page2") },
  "act_1111111111/insights@account": { body: fx("account-totals") },
});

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

test("parse: dollars, $0 rows dropped, source is Meta, objective kept", () => {
  const rows = parseInsights(fx("insights-page1"), { from: "2026-11-17", to: "2026-12-16" }, "USD");
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { date: "2026-12-01", campaignId: "c1", campaignName: "Turf leads - Phoenix", channel: "OUTCOME_LEADS", sourceName: META_SOURCE, cost: 41.27, clicks: 52, impressions: 3100, conversions: 0 });
});

test("parse is strict: multi-day rows, days outside the window, other currencies, bad numbers all fail", () => {
  const w = { from: "2026-11-17", to: "2026-12-16" };
  const row = (x: Record<string, unknown>) => ({ data: [{ campaign_id: "c1", spend: "1.00", date_start: "2026-12-01", date_stop: "2026-12-01", ...x }] });
  assert.throws(() => parseInsights(row({ date_stop: "2026-12-02" }), w, "USD"), /single day/);
  assert.throws(() => parseInsights(row({ date_start: "2026-12-17", date_stop: "2026-12-17" }), w, "USD"), /outside/);
  assert.throws(() => parseInsights(row({ account_currency: "CAD" }), w, "USD"), /CAD/);
  assert.throws(() => parseInsights(row({ spend: "abc" }), w, "USD"), /number/);
  assert.throws(() => parseInsights(row({ campaign_id: null }), w, "USD"), /campaign/);
  assert.throws(() => parseInsights({}, w, "USD"), /no data/);
  const dup = [{ date: "2026-12-01", campaignId: "c1" }, { date: "2026-12-01", campaignId: "c1" }] as Parameters<typeof assertNoDuplicates>[0];
  assert.throws(() => assertNoDuplicates(dup), /twice/);
});

test("pull: picked account, every page, mocked Graph only", async () => {
  const g = mockGraph(happyRoutes());
  const pull = await pullMetaSpend(g.get, "1111111111", NOW);
  assert.equal(pull.account.name, "Test Account A");
  assert.deepEqual([pull.from, pull.to], ["2026-11-17", "2026-12-16"]);
  assert.equal(pull.pages, 3, "2 campaign pages + 1 account-total page");
  assert.deepEqual(pull.checks.filter((c) => c.status === "confirmed").map((c) => c.day), ["2026-12-01", "2026-12-02"]);
  assert.equal(pull.checks.filter((c) => c.status === "no_total").length, 28, "days with no account total from Meta are not assumed $0");
  assert.deepEqual(pull.rows.map((r) => [r.date, r.cost]), [["2026-12-01", 41.27], ["2026-12-02", 38.9]]);
  assert.ok(g.calls.every((c) => !("access_token" in c.params)));
  assert.ok(g.calls.every((c) => !c.path.includes("2222222222")), "never touches an account that wasn't picked");
});

test("account selection is explicit: none picked, or not visible to the token → nothing read, no fallback", async () => {
  const g = mockGraph(happyRoutes());
  await assert.rejects(pullMetaSpend(g.get, "", NOW), /Pick which Meta ad account/);
  assert.equal(g.calls.length, 0);
  await assert.rejects(pullMetaSpend(g.get, "3333333333", NOW), /can't see ad account 3333333333/);
  assert.ok(g.calls.every((c) => c.path === "me/adaccounts"), "only listed accounts; no spend read for any other account");
});

test("account in another currency is refused (no conversion guessed)", async () => {
  const g = mockGraph({ ...happyRoutes(), act_1111111111: { body: { ...fx("account-a"), currency: "EUR" } } });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /EUR/);
});

test("failures: expired token, missing permission, rate limit, server error, a failed second page", async () => {
  await assert.rejects(pullMetaSpend(mockGraph({ "me/adaccounts": { status: 400, body: fx("error-token") } }).get, "1111111111", NOW), /expired, revoked or wrong/);
  await assert.rejects(pullMetaSpend(mockGraph({ ...happyRoutes(), "act_1111111111/insights": { status: 403, body: fx("error-permission") } }).get, "1111111111", NOW), /view performance/);
  await assert.rejects(pullMetaSpend(mockGraph({ ...happyRoutes(), "act_1111111111/insights": { status: 400, body: fx("error-rate") } }).get, "1111111111", NOW), /too often/);
  await assert.rejects(pullMetaSpend(mockGraph({ ...happyRoutes(), "act_1111111111/insights#p2": { status: 500, body: {} } }).get, "1111111111", NOW), /servers/);
});

test("paging that never ends, or repeats, stops and saves nothing", async () => {
  let n = 0;
  const endless = mockGraph({ ...happyRoutes(), "act_1111111111/insights": () => ({ body: { data: [], paging: { next: "x", cursors: { after: `c${n++}` } } } }) });
  await assert.rejects(pullMetaSpend(endless.get, "1111111111", NOW), /kept sending more pages/);
  assert.ok(endless.calls.filter((c) => c.path.endsWith("/insights")).length <= MAX_PAGES);
  const repeat = mockGraph({ ...happyRoutes(), "act_1111111111/insights": { body: { data: [], paging: { next: "x", cursors: { after: "same" } } } }, "act_1111111111/insights#same": { body: { data: [], paging: { next: "x", cursors: { after: "same" } } } } });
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
  const q = new URL(requestUrl("https://graph.facebook.com/v27.0", r)).searchParams;
  assert.equal(q.get("time_increment"), "1");
  assert.equal(q.get("time_range"), '{"since":"2026-11-17","until":"2026-12-16"}');
  assert.equal(q.get("time_ranges"), null);
});

test("replies that aren't daily are refused, so nothing is saved: all_days (Meta's default) and 7-day slices", async () => {
  const w = { from: "2026-11-17", to: "2026-12-16" };
  assert.throws(() => parseInsights(fx("insights-all-days"), w, "USD"), /single day/);
  assert.throws(() => parseInsights(fx("insights-7-day"), w, "USD"), /single day/);
  const g = mockGraph({ ...happyRoutes(), "act_1111111111/insights": { body: fx("insights-all-days") } });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /single day/);
});

test("daily rows across a month boundary land on their own day and campaign; whole-dollar spend parses", () => {
  const rows = parseInsights(fx("insights-month-edge"), { from: "2026-11-17", to: "2026-12-16" }, "USD");
  assert.deepEqual(rows.map((r) => [r.date, r.campaignId, r.cost]), [["2026-11-30", "c1", 12.34], ["2026-12-01", "c1", 15.66], ["2026-12-01", "c3", 7]]);
  const nov = rows.filter((r) => r.date.startsWith("2026-11")).reduce((a, r) => a + r.cost, 0);
  const dec = rows.filter((r) => r.date.startsWith("2026-12")).reduce((a, r) => a + r.cost, 0);
  assert.equal(nov, 12.34); assert.equal(Math.round(dec * 100) / 100, 22.66);
});

test("Meta's 'too much data' error (100 / 1487534) is explained and saves nothing", async () => {
  assert.match(metaErrorMessage(400, fx("error-too-much-data")), /too much data/);
  const g = mockGraph({ ...happyRoutes(), "act_1111111111/insights": { status: 400, body: fx("error-too-much-data") } });
  await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /too much data/);
});

// ───────────── re-review fixes (2026-12-18) ─────────────

test("paging: 'there is a next page' with no cursor is an error, never a silent last page", async () => {
  assert.equal(nextCursor({ paging: { cursors: { after: "z" } } }), null, "no paging.next = last page");
  assert.equal(nextCursor({ paging: { next: "x", cursors: { after: "z" } } }), "z");
  assert.throws(() => nextCursor({ paging: { next: "x" } }), /no way to ask for it/);
  assert.throws(() => nextCursor({ paging: { next: "x", cursors: { after: "" } } }), /no way to ask for it/);
  const campaigns = mockGraph({ ...happyRoutes(), "act_1111111111/insights": { body: { data: fx("insights-page1").data, paging: { next: "x" } } } });
  await assert.rejects(pullMetaSpend(campaigns.get, "1111111111", NOW), /no way to ask for it/);
  const totals = mockGraph({ ...happyRoutes(), "act_1111111111/insights@account": { body: { data: [], paging: { next: "x" } } } });
  await assert.rejects(pullMetaSpend(totals.get, "1111111111", NOW), /no way to ask for it/);
  const accounts = mockGraph({ ...happyRoutes(), "me/adaccounts": { body: { data: [], paging: { next: "x" } } } });
  await assert.rejects(pullMetaSpend(accounts.get, "1111111111", NOW), /no way to ask for it/, "not a misleading 'can't see account'");
});

test("spend amounts: only plain non-negative decimals; missing, null, empty, 1e3, 1,234 and negatives are refused", () => {
  for (const ok of [["12", 12], ["12.3", 12.3], ["12.345", 12.35], [7, 7], ["0", 0], ["0.00", 0]] as const) assert.equal(money(ok[0]), ok[1]);
  for (const bad of [undefined, null, "", " ", "1e3", "1,234.50", "-1", "abc", NaN, Infinity, {}]) assert.equal(money(bad), null, String(bad));
  const w = { from: "2026-11-17", to: "2026-12-16" };
  for (const spend of [undefined, null, ""]) assert.throws(() => parseInsights({ data: [{ campaign_id: "c1", spend, date_start: "2026-12-01", date_stop: "2026-12-01" }] }, w, "USD"), /no spend amount/);
});

test("days count only when Meta's account total confirms them; no row is never assumed to be $0", () => {
  const w = { from: "2026-12-01", to: "2026-12-04" };
  const rows = parseInsights({ data: [
    { campaign_id: "c1", spend: "10.00", date_start: "2026-12-01", date_stop: "2026-12-01" },
    { campaign_id: "c2", spend: "5.50", date_start: "2026-12-01", date_stop: "2026-12-01" },
    { campaign_id: "c1", spend: "10.00", date_start: "2026-12-03", date_stop: "2026-12-03" },
  ] }, { from: "2026-11-17", to: "2026-12-16" }, "USD");
  const totals = parseAccountTotals({ data: [
    { spend: "15.50", date_start: "2026-12-01", date_stop: "2026-12-01" }, // matches
    { spend: "0.00", date_start: "2026-12-02", date_stop: "2026-12-02" },  // Meta says $0: confirmed
    { spend: "12.00", date_start: "2026-12-03", date_stop: "2026-12-03" }, // a campaign missing (e.g. deleted): mismatch
  ] }, w, "USD");                                                           // Dec 4: no account row at all
  assert.deepEqual(confirmDays(w, rows, totals).map((c) => [c.day, c.status]), [["2026-12-01", "confirmed"], ["2026-12-02", "confirmed"], ["2026-12-03", "mismatch"], ["2026-12-04", "no_total"]]);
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

test("empty replies: no campaign rows and no account totals → nothing confirmed; account totals of $0 → confirmed $0 days", async () => {
  const empty = await pullMetaSpend(mockGraph({ ...happyRoutes(), "act_1111111111/insights": { body: { data: [] } }, "act_1111111111/insights@account": { body: { data: [] } } }).get, "1111111111", NOW);
  assert.equal(empty.checks.filter((c) => c.status === "confirmed").length, 0);
  const zeros = { data: Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.parse("2026-11-17T00:00:00Z") + i * 864e5).toISOString().slice(0, 10); return { spend: "0.00", date_start: d, date_stop: d }; }) };
  const z = await pullMetaSpend(mockGraph({ ...happyRoutes(), "act_1111111111/insights": { body: { data: [] } }, "act_1111111111/insights@account": { body: zeros } }).get, "1111111111", NOW);
  assert.equal(z.checks.filter((c) => c.status === "confirmed").length, 30);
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

test("account with no or unknown time zone is refused (days can't be lined up)", async () => {
  for (const tz of [null, "Not/AZone"]) {
    const g = mockGraph({ ...happyRoutes(), act_1111111111: { body: { ...fx("account-a"), timezone_name: tz } } });
    await assert.rejects(pullMetaSpend(g.get, "1111111111", NOW), /time zone/);
  }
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
  // Wrap the happy mock so chosen paths answer with version headers.
  const withHeaders = (match: (req: MetaRequest) => boolean, extra: { served?: string; warning?: string }): MetaGet => {
    const g = mockGraph(happyRoutes());
    return async (req) => { const r = await g.get(req); return { ...r, requested: "v27.0", served: "v27.0", ...(match(req) ? extra : {}) }; };
  };
  // Baseline: matching served version on every reply works.
  const ok = await pullMetaSpend(withHeaders(() => false, {}), "1111111111", NOW);
  assert.equal(ok.rows.length, 2);
  const cases: [string, (req: MetaRequest) => boolean][] = [
    ["account list", (r) => r.path === "me/adaccounts"],
    ["account", (r) => r.path === "act_1111111111"],
    ["second campaign page", (r) => r.params.after === "p2"],
    ["account totals", (r) => r.params.level === "account"],
  ];
  for (const [name, match] of cases) {
    await assert.rejects(pullMetaSpend(withHeaders(match, { warning: "auto-upgraded to v28.0" }), "1111111111", NOW), /version warning/, `warning on ${name}`);
    await assert.rejects(pullMetaSpend(withHeaders(match, { served: "v28.0" }), "1111111111", NOW), /answered on v28\.0/, `other version on ${name}`);
  }
  // Version trouble is checked before the HTTP status, so an error reply with a warning still names the version.
  const g = mockGraph({ ...happyRoutes(), "me/adaccounts": { status: 400, body: fx("error-token") } });
  await assert.rejects(pullMetaSpend(async (req) => ({ ...(await g.get(req)), requested: "v27.0", warning: "deprecated version" }), "1111111111", NOW), /version warning/);
});

test("paging: an empty page that still has a next link doesn't end the pull; rows on the later page are fetched and kept", async () => {
  // Meta's pagination guide: a page can be empty (privacy/visibility filtering) and still have `next`; only a missing `next` ends the list.
  const page2 = fx("insights-page1").data;
  for (const level of ["campaign", "account"] as const) {
    const routes = level === "campaign"
      ? { ...happyRoutes(),
          "act_1111111111/insights": { body: { data: [], paging: { cursors: { after: "e1" }, next: "https://graph.facebook.com/v27.0/act_1111111111/insights?after=e1" } } },
          "act_1111111111/insights#e1": { body: { data: page2, paging: { cursors: { after: "p2" }, next: "https://graph.facebook.com/v27.0/act_1111111111/insights?after=p2" } } } }
      : { ...happyRoutes(),
          "act_1111111111/insights@account": (req: MetaRequest) => req.params.after === "e1"
            ? { body: fx("account-totals") }
            : { body: { data: [], paging: { cursors: { after: "e1" }, next: "https://graph.facebook.com/v27.0/act_1111111111/insights?after=e1" } } } };
    const g = mockGraph(routes);
    const pull = await pullMetaSpend(g.get, "1111111111", NOW);
    const asked = g.calls.filter((c) => c.path === "act_1111111111/insights" && (c.params.level === "account") === (level === "account")).map((c) => c.params.after ?? "first");
    assert.deepEqual(asked, level === "campaign" ? ["first", "e1", "p2"] : ["first", "e1"], `${level}: kept paging past the empty page`);
    assert.deepEqual(pull.rows.map((r) => [r.date, r.cost]), [["2026-12-01", 41.27], ["2026-12-02", 38.9]], `${level}: later rows kept`);
    assert.deepEqual(pull.checks.filter((c) => c.status === "confirmed").map((c) => c.day), ["2026-12-01", "2026-12-02"], `${level}: later account totals kept`);
    assert.equal(pull.pages, 4, `${level}: 4 pages in all`);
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

test("pull refuses a missing or unknown account zone before reading any insights", async () => {
  for (const tz of [undefined, "", "Not/AZone"]) {
    const g = mockGraph({ ...happyRoutes(), act_1111111111: { body: { ...fx("account-a"), timezone_name: tz } } });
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

test("campaign ids are numeric strings (v27): two large ids with the same name stay distinct, never rounded, and stay unmatched", () => {
  // Past 2^53 these two differ by 1 but become the same JavaScript number, so any numeric handling would merge them.
  const ID1 = "120210000000000001", ID2 = "120210000000000002";
  assert.equal(Number(ID1), Number(ID2), "the trap: as numbers they collide");
  const day = "2026-12-01";
  const reply = { data: [
    { campaign_id: ID1, campaign_name: "Boundless V2", spend: "6.00", impressions: "100", clicks: "3", date_start: day, date_stop: day, account_currency: "USD" },
    { campaign_id: ID2, campaign_name: "Boundless V2", spend: "4.00", impressions: "80", clicks: "2", date_start: day, date_stop: day, account_currency: "USD" },
  ] };
  const rows = assertNoDuplicates(parseInsights(reply, { from: "2026-11-17", to: "2026-12-16" }, "USD"));
  assert.deepEqual(rows.map((r) => r.campaignId), [ID1, ID2], "kept exactly as Meta sent them");
  assert.ok(rows.every((r) => typeof r.campaignId === "string"));
  // The same id twice on one day is still a duplicate (and is refused).
  assert.throws(() => assertNoDuplicates(parseInsights({ data: [reply.data[0], reply.data[0]] }, { from: "2026-11-17", to: "2026-12-16" }, "USD")));
  // Reports see two campaigns with one name that month → the deal's campaign is ambiguous, so it stays unmatched.
  const ids = new Set(rows.map((r) => r.campaignId));
  const camp = [{ month: "2026-12", name: "Boundless V2", spend: 10, ...(ids.size > 1 ? { ambiguous: true } : {}) }];
  assert.equal(matchMetaCampaign("Meta · Boundless V2", "2026-12", camp).status, "ambiguous");
});
