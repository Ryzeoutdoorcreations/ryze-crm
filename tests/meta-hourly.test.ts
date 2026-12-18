// Meta hourly spend → Arizona days (David 2026-12-18): placing each hour of the ad account's clock on its Arizona day,
// clock changes, month and year edges, the checks that confirm a day, and the saved rows. Synthetic data and a mocked
// Graph API only (tests/meta-hourly-fake.ts). No network, no real accounts or tokens.
// Run: npx tsx --test tests/meta-hourly.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAY_BASIS, arizonaDayOfHour, arizonaMap, chunkDays, metaFiguresStatus, pullMetaSpend, type MetaRequest,
} from "../src/lib/meta-ads-core";
import { BREAKDOWN, expectedByArizonaDay, hourlyGraph, kindOf, label, type HourSpend } from "./meta-hourly-fake";

const LA = "America/Los_Angeles";
const at = (iso: string) => new Date(iso);
const sum = (rows: { cost: number }[]) => Math.round(rows.reduce((a, r) => a + r.cost * 100, 0));
const byDay = (rows: { date: string; cost: number }[]) => { const m = new Map<string, number>(); for (const r of rows) m.set(r.date, (m.get(r.date) ?? 0) + Math.round(r.cost * 100)); return m; };
/** Spend that differs by day and hour, so a misplaced hour changes a day's total. */
const varied: HourSpend = (d, h, c) => (c === "c1" ? 100 + h * 3 + Number(d.slice(8, 10)) : c === "c2" ? (h % 5 === 0 ? 250 + Number(d.slice(5, 7)) : 0) : 0);
const two = [{ id: "c1", name: "Turf leads" }, { id: "c2", name: "Boundless V2" }];

// ───────────── placing hours ─────────────

test("Los Angeles in winter: only the 11 PM hour moves, to the next Arizona day", () => {
  for (let h = 0; h <= 22; h++) assert.equal(arizonaDayOfHour("2026-12-10", h, LA), "2026-12-10", `hour ${h}`);
  assert.equal(arizonaDayOfHour("2026-12-10", 23, LA), "2026-12-11");
  assert.equal(arizonaDayOfHour("2026-11-30", 23, LA), "2026-12-01", "month edge");
  assert.equal(arizonaDayOfHour("2026-12-31", 23, LA), "2027-01-01", "year edge");
  assert.equal(arizonaDayOfHour("2027-02-28", 23, LA), "2027-03-01", "end of February");
});

test("Los Angeles in summer: every hour stays on its own day (same clock as Arizona)", () => {
  for (let h = 0; h <= 23; h++) assert.equal(arizonaDayOfHour("2026-07-10", h, LA), "2026-07-10", `hour ${h}`);
  assert.equal(arizonaDayOfHour("2026-07-31", 23, LA), "2026-07-31");
});

test("clock-change days: no hour needs a guess about how Meta labels it", () => {
  // Spring forward, Sunday 2026-03-08: 2 AM doesn't exist in Los Angeles. Every hour, including a "2 AM" bucket if Meta
  // ever sent one, lands on March 8 in Arizona; the 11 PM hour (already daylight time) stays on March 8 too.
  for (let h = 0; h <= 23; h++) assert.equal(arizonaDayOfHour("2026-03-08", h, LA), "2026-03-08", `Mar 8 hour ${h}`);
  assert.equal(arizonaDayOfHour("2026-03-07", 23, LA), "2026-03-08", "Saturday 11 PM (still standard time) is Sunday in Arizona");
  assert.equal(arizonaDayOfHour("2026-03-09", 23, LA), "2026-03-09");
  // Fall back, Sunday 2026-11-01: 1 AM happens twice; both readings are Nov 1 in Arizona. 11 PM is standard time → Nov 2.
  for (let h = 0; h <= 22; h++) assert.equal(arizonaDayOfHour("2026-11-01", h, LA), "2026-11-01", `Nov 1 hour ${h}`);
  assert.equal(arizonaDayOfHour("2026-11-01", 23, LA), "2026-11-02");
  assert.equal(arizonaDayOfHour("2026-10-31", 23, LA), "2026-10-31", "Saturday 11 PM is still daylight time");
});

test("other zones: Phoenix unchanged, New York's first two hours go back a day, UTC by offset", () => {
  for (let h = 0; h <= 23; h++) assert.equal(arizonaDayOfHour("2026-12-10", h, "America/Phoenix"), "2026-12-10");
  assert.equal(arizonaDayOfHour("2026-12-10", 0, "America/New_York"), "2026-12-09");
  assert.equal(arizonaDayOfHour("2026-12-10", 1, "America/New_York"), "2026-12-09");
  assert.equal(arizonaDayOfHour("2026-12-10", 2, "America/New_York"), "2026-12-10");
  assert.equal(arizonaDayOfHour("2026-07-10", 2, "America/New_York"), "2026-07-09", "summer: three hours ahead");
  assert.equal(arizonaDayOfHour("2026-12-10", 6, "UTC"), "2026-12-09");
  assert.equal(arizonaDayOfHour("2026-12-10", 7, "UTC"), "2026-12-10");
});

test("zones that aren't whole hours from Arizona, unknown zones and bad hours are refused", () => {
  for (const tz of ["Asia/Kolkata", "America/St_Johns", "Asia/Kathmandu", "Australia/Adelaide"]) assert.throws(() => arizonaDayOfHour("2026-12-10", 5, tz), /whole number of hours/, tz);
  // Lord Howe is half an hour off only part of the year: refused around a day where it is.
  assert.throws(() => arizonaDayOfHour("2026-06-10", 5, "Australia/Lord_Howe"), /whole number of hours/);
  assert.throws(() => arizonaDayOfHour("2026-12-10", 5, "Not/AZone"), /Unknown time zone/);
  for (const h of [-1, 24, 1.5]) assert.throws(() => arizonaDayOfHour("2026-12-10", h, LA), /day and hour/);
  assert.throws(() => arizonaDayOfHour("2026-13-01", 5, LA), /day and hour/);
});

test("which ad-account days feed each Arizona day", () => {
  const { sources } = arizonaMap("2026-02-25", "2026-11-05", LA);
  const src = (d: string) => [...(sources.get(d) ?? [])].sort();
  assert.deepEqual(src("2026-12-01"), [], "outside the map");
  assert.deepEqual(src("2026-03-01"), ["2026-02-28", "2026-03-01"]);
  assert.deepEqual(src("2026-03-08"), ["2026-03-07", "2026-03-08"], "spring-forward day still gets Saturday's 11 PM");
  assert.deepEqual(src("2026-03-09"), ["2026-03-09"], "from then on, one day each");
  assert.deepEqual(src("2026-07-04"), ["2026-07-04"]);
  assert.deepEqual(src("2026-11-01"), ["2026-11-01"]);
  assert.deepEqual(src("2026-11-02"), ["2026-11-01", "2026-11-02"], "first day with the 11 PM hour moved");
  assert.deepEqual(chunkDays("2026-11-16", "2026-12-16"), [{ from: "2026-11-16", to: "2026-11-23" }, { from: "2026-11-24", to: "2026-12-01" }, { from: "2026-12-02", to: "2026-12-09" }, { from: "2026-12-10", to: "2026-12-16" }]);
});

// ───────────── whole pulls ─────────────

/** A pull's rows match the expected Arizona-day totals, and every day is confirmed. */
async function pullAndCompare(now: Date, tz: string, spend: HourSpend) {
  const g = hourlyGraph({ account: { id: "1111111111", tz }, campaigns: two, spend, pageSize: 300 });
  const pull = await pullMetaSpend(g.get, "1111111111", now);
  const expected = expectedByArizonaDay(pull.from, pull.to, tz, ["c1", "c2"], spend, arizonaDayOfHour);
  const confirmed = pull.checks.filter((c) => c.status === "confirmed").map((c) => c.day);
  const got = byDay(pull.rows);
  for (const d of confirmed) assert.equal(got.get(d) ?? 0, expected.get(d) ?? 0, `${tz} ${d}`);
  for (const c of pull.checks.filter((c) => c.status === "confirmed")) assert.equal(Math.round((c.accountTotal ?? 0) * 100), expected.get(c.day) ?? 0, `account total on ${c.day}`);
  return { pull, g, expected, confirmed };
}

test("winter pull, Los Angeles account: Arizona days get the previous day's 11 PM, and nothing is lost or counted twice", async () => {
  const { pull, confirmed, expected } = await pullAndCompare(at("2026-12-18T01:00:00Z"), LA, varied);
  assert.equal(confirmed.length, 30);
  // Dec 11 in Arizona = LA Dec 11 0–10 PM + LA Dec 10 11 PM.
  let dec11 = 0;
  for (let h = 0; h <= 22; h++) dec11 += varied("2026-12-11", h, "c1") + varied("2026-12-11", h, "c2");
  dec11 += varied("2026-12-10", 23, "c1") + varied("2026-12-10", 23, "c2");
  assert.equal(byDay(pull.rows).get("2026-12-11"), dec11);
  // Over the window, the total is exactly LA Nov 16 11 PM through LA Dec 16 10 PM.
  let all = 0;
  for (const v of expected.values()) all += v;
  assert.equal(sum(pull.rows), all);
  assert.equal(pull.rows.find((r) => r.date === "2026-12-11" && r.campaignId === "c2")?.campaignName, "Boundless V2");
});

test("summer pull, Los Angeles account: Arizona days are the account's own days", async () => {
  const { pull, confirmed } = await pullAndCompare(at("2026-07-18T19:00:00Z"), LA, varied);
  assert.equal(confirmed.length, 30);
  assert.deepEqual([pull.from, pull.to], ["2026-06-18", "2026-07-17"]);
  for (const d of confirmed) {
    let own = 0;
    for (let h = 0; h < 24; h++) own += varied(d, h, "c1") + varied(d, h, "c2");
    assert.equal(byDay(pull.rows).get(d), own, d);
  }
});

test("pulls across both clock changes, a month edge and a year edge: every day confirmed, totals exact", async () => {
  for (const now of ["2026-03-20T12:00:00Z", "2026-11-10T12:00:00Z", "2027-01-05T12:00:00Z", "2026-03-02T12:00:00Z"]) {
    const { confirmed, pull } = await pullAndCompare(at(now), LA, varied);
    assert.equal(confirmed.length, 30, now);
    assert.ok(pull.checks.every((c) => c.status === "confirmed"), now);
  }
  const { pull } = await pullAndCompare(at("2027-01-05T12:00:00Z"), LA, varied);
  assert.ok(pull.rows.some((r) => r.date === "2027-01-01"), "LA Dec 31 11 PM is on Arizona Jan 1");
});

test("Phoenix and New York accounts", async () => {
  const phx = await pullAndCompare(at("2026-12-18T01:00:00Z"), "America/Phoenix", varied);
  assert.equal(phx.confirmed.length, 30);
  assert.deepEqual([phx.pull.pulledFrom, phx.pull.pulledTo], ["2026-11-16", "2026-12-16"]);
  // New York is ahead: Arizona's last day needs New York's next day (its first two hours), which isn't over yet.
  const ny = await pullAndCompare(at("2026-12-18T12:00:00Z"), "America/New_York", varied);
  assert.deepEqual(ny.pull.checks.filter((c) => c.status !== "confirmed").map((c) => [c.day, c.status]), [["2026-12-17", "incomplete"]]);
  assert.ok(!ny.pull.rows.some((r) => r.date === "2026-12-17"), "an incomplete day saves nothing");
});

test("just after Arizona midnight: Arizona's yesterday needs a Los Angeles day that isn't over → incomplete, not saved", async () => {
  // 00:30 Dec 18 in Arizona = 11:30 PM Dec 17 in Los Angeles.
  const g = hourlyGraph({ campaigns: two, spend: varied, pageSize: 300 });
  const pull = await pullMetaSpend(g.get, "1111111111", at("2026-12-18T07:30:00Z"));
  assert.deepEqual([pull.from, pull.to, pull.pulledTo], ["2026-11-18", "2026-12-17", "2026-12-16"]);
  assert.deepEqual(pull.checks.filter((c) => c.status !== "confirmed").map((c) => [c.day, c.status, c.sourceDays]), [["2026-12-17", "incomplete", ["2026-12-16", "2026-12-17"]]]);
  assert.ok(!pull.rows.some((r) => r.date === "2026-12-17"));
  assert.ok(g.calls.filter((c) => c.path.endsWith("/insights")).every((c) => JSON.parse(c.params.time_range).until <= "2026-12-16"), "never asks for a day that isn't over on Meta's clock");
});

// ───────────── what stops a day counting ─────────────

const NOW = at("2026-12-18T01:00:00Z");
const pullWith = (mutate: (kind: string, rows: Record<string, unknown>[], req: MetaRequest) => Record<string, unknown>[], spend: HourSpend = varied) =>
  pullMetaSpend(hourlyGraph({ campaigns: two, spend, mutate }).get, "1111111111", NOW);
const bad = (p: Awaited<ReturnType<typeof pullMetaSpend>>) => p.checks.filter((c) => c.status !== "confirmed").map((c) => [c.day, c.status]);
const acctBad = (p: Awaited<ReturnType<typeof pullMetaSpend>>) => p.accountChecks.filter((c) => c.status !== "confirmed").map((c) => [c.day, c.status, c.badHours]);
const is = (r: Record<string, unknown>, day: string, h: number) => r.date_start === day && r[BREAKDOWN] === label(h);

test("an hour missing from the account's hours: that Los Angeles day and both Arizona days it feeds are mismatches", async () => {
  const p = await pullWith((k, rows) => (k === "account-hourly" ? rows.filter((r) => !is(r, "2026-12-05", 9)) : rows));
  assert.deepEqual(acctBad(p), [["2026-12-05", "mismatch", [9]]]);
  assert.deepEqual(bad(p), [["2026-12-05", "mismatch"], ["2026-12-06", "mismatch"]], "Dec 6 in Arizona holds LA Dec 5's 11 PM");
  assert.ok(p.rows.some((r) => r.date === "2026-12-05"), "rows for unconfirmed days are still saved (reports don't use them)");
});

test("a campaign missing from one hour, an extra campaign hour, and hours that don't add up to the daily total", async () => {
  const miss = await pullWith((k, rows) => (k === "campaign-hourly" ? rows.filter((r) => !(is(r, "2026-12-03", 10) && r.campaign_id === "c2")) : rows));
  assert.deepEqual(acctBad(miss), [["2026-12-03", "mismatch", [10]]]);
  const extra = await pullWith((k, rows) => { const src = rows.find((r) => is(r, "2026-12-03", 4)); return k === "campaign-hourly" && src ? [...rows, { ...src, campaign_id: "c9", campaign_name: "Ghost", spend: "1.00" }] : rows; });
  assert.deepEqual(acctBad(extra), [["2026-12-03", "mismatch", [4]]]);
  const total = await pullWith((k, rows) => (k === "daily" ? rows.map((r) => (r.date_start === "2026-12-08" ? { ...r, spend: (Number(r.spend) + 0.01).toFixed(2) } : r)) : rows));
  assert.deepEqual(acctBad(total), [["2026-12-08", "mismatch", []]]);
  assert.deepEqual(bad(total), [["2026-12-08", "mismatch"], ["2026-12-09", "mismatch"]]);
});

test("a day with nothing from Meta (no daily total, no hours) stays unconfirmed, and so do the Arizona days it feeds", async () => {
  const quiet: HourSpend = (d, h, c) => (d === "2026-12-07" ? 0 : varied(d, h, c));
  const p = await pullWith((_k, rows) => rows, quiet);
  assert.deepEqual(acctBad(p), [["2026-12-07", "no_total", []]]);
  assert.deepEqual(bad(p), [["2026-12-07", "no_total"], ["2026-12-08", "no_total"]]);
  // A daily total with no hours at all is a mismatch, not a confirmation.
  const noHours = await pullWith((k, rows) => (k === "account-hourly" || k === "campaign-hourly" ? rows.filter((r) => r.date_start !== "2026-12-07") : rows));
  assert.deepEqual(acctBad(noHours), [["2026-12-07", "mismatch", []]]);
});

test("a repeated hour (e.g. Meta sending the doubled 1 AM twice) flags only its own day; it's counted once", async () => {
  const dupOn = (day: string, h: number) => (k: string, rows: Record<string, unknown>[]) => { const r = rows.find((x) => is(x, day, h)); return (k === "account-hourly" || k === "campaign-hourly") && r ? [...rows, r] : rows; };
  const p = await pullMetaSpend(hourlyGraph({ campaigns: two, spend: varied, mutate: dupOn("2026-11-01", 1) }).get, "1111111111", at("2026-11-10T12:00:00Z"));
  assert.deepEqual(acctBad(p), [["2026-11-01", "mismatch", [1]]]);
  // Los Angeles Nov 1 feeds Arizona Nov 1 (0-10 PM) and Nov 2 (11 PM); every other day is still confirmed.
  assert.deepEqual(bad(p), [["2026-11-01", "mismatch"], ["2026-11-02", "mismatch"]]);
  assert.equal(p.checks.filter((c) => c.status === "confirmed").length, 28);
  const q = await pullWith(dupOn("2026-12-05", 1));
  assert.deepEqual(bad(q), [["2026-12-05", "mismatch"], ["2026-12-06", "mismatch"]]);
  assert.equal(q.checks.filter((c) => c.status === "confirmed").length, 28);
  let dec5 = 0;
  for (let h = 0; h <= 22; h++) dec5 += varied("2026-12-05", h, "c1") + varied("2026-12-05", h, "c2");
  dec5 += varied("2026-12-04", 23, "c1") + varied("2026-12-04", 23, "c2");
  assert.equal(byDay(q.rows).get("2026-12-05"), dec5, "the repeated hour is counted once in the saved rows");
});

test("New York's missing spring-forward 2 AM straddles Arizona midnight: no spend there → pull fine; spend there → only that day flagged", async () => {
  assert.throws(() => arizonaDayOfHour("2026-03-08", 2, "America/New_York"), /one Arizona day/);
  const ny = { id: "1111111111", tz: "America/New_York" };
  const ok = await pullMetaSpend(hourlyGraph({ account: ny, campaigns: two, spend: (d, h, c) => (d === "2026-03-08" && h === 2 ? 0 : varied(d, h, c)) }).get, "1111111111", at("2026-03-20T12:00:00Z"));
  assert.deepEqual(bad(ok), [["2026-03-19", "incomplete"]], "only the usual last-day wait for a zone ahead of Arizona");
  const sent = await pullMetaSpend(hourlyGraph({ account: ny, campaigns: two, spend: varied }).get, "1111111111", at("2026-03-20T12:00:00Z"));
  assert.deepEqual(acctBad(sent), [["2026-03-08", "mismatch", [2]]]);
  assert.deepEqual(bad(sent).filter(([, s]) => s !== "incomplete"), [["2026-03-07", "mismatch"], ["2026-03-08", "mismatch"]], "both Arizona days it could belong to");
});

test("strict replies: a bad hour label, a third decimal, a row outside the chunk → whole pull refused", async () => {
  await assert.rejects(pullWith((k, rows) => (k === "campaign-hourly" ? rows.map((r, i) => (i === 5 ? { ...r, [BREAKDOWN]: "05:00:00 - 06:59:59" } : r)) : rows)), /clear hour/);
  await assert.rejects(pullWith((k, rows) => (k === "account-hourly" ? rows.map((r, i) => (i === 5 ? { ...r, spend: "1.005" } : r)) : rows)), /dollars and cents/);
  await assert.rejects(pullWith((k, rows) => (k === "daily" ? rows.map((r, i) => (i === 0 ? { ...r, spend: "12.345" } : r)) : rows)), /no spend amount/);
  await assert.rejects(pullWith((k, rows, req) => (k === "campaign-hourly" ? [...rows, { ...rows[0], date_start: JSON.parse(req.params.time_range).until > "2026-12-10" ? "2026-11-20" : "2026-12-15", date_stop: JSON.parse(req.params.time_range).until > "2026-12-10" ? "2026-11-20" : "2026-12-15" }] : rows)), /outside the days/);
});

test("requests: every insights call is GET-shaped, chunked, has time_increment=1 + time_range, hourly calls carry the breakdown", async () => {
  const g = hourlyGraph({ campaigns: two, spend: varied });
  await pullMetaSpend(g.get, "1111111111", NOW);
  const ins = g.calls.filter((c) => c.path === "act_1111111111/insights");
  assert.equal(ins.length, 12);
  for (const c of ins) {
    assert.equal(c.params.time_increment, "1");
    assert.ok(!("time_ranges" in c.params) && !("date_preset" in c.params) && !("access_token" in c.params));
    const { since, until } = JSON.parse(c.params.time_range);
    assert.ok(since >= "2026-11-16" && until <= "2026-12-16" && since <= until);
    assert.equal(c.params.breakdowns === "hourly_stats_aggregated_by_advertiser_time_zone", kindOf(c) !== "daily");
  }
  for (const k of ["daily", "account-hourly", "campaign-hourly"]) {
    const ranges = ins.filter((c) => kindOf(c) === k).map((c) => JSON.parse(c.params.time_range)).sort((a, b) => a.since.localeCompare(b.since));
    assert.equal(ranges[0].since, "2026-11-16"); assert.equal(ranges[ranges.length - 1].until, "2026-12-16");
    for (let i = 1; i < ranges.length; i++) assert.equal(Date.parse(ranges[i].since) - Date.parse(ranges[i - 1].until), 864e5, `${k}: chunks touch, no gap or overlap`);
  }
});

test("saved rows: per Arizona day per campaign, $0 dropped, clicks summed, latest name kept", async () => {
  const p = await pullMetaSpend(hourlyGraph({ campaigns: [{ id: "c1", name: "Old name" }], spend: (d, h) => (d === "2026-12-02" && (h === 1 || h === 20) ? 150 : 0),
    mutate: (k, rows) => (k === "campaign-hourly" ? rows.map((r) => (r[BREAKDOWN] === label(20) ? { ...r, campaign_name: "New name" } : r)) : rows) }).get, "1111111111", NOW);
  assert.deepEqual(p.rows.map((r) => [r.date, r.campaignId, r.campaignName, r.cost, r.clicks, r.sourceName]), [["2026-12-02", "c1", "New name", 3, 6, "Meta"]]);
});

// ───────────── when reports may use the figures ─────────────

test("figures: hourly (Arizona-day) data skips the clock-match rule but still needs a zone confirmed by a Meta pull", () => {
  const months = ["2026-11", "2026-12", "2027-01"];
  assert.deepEqual(metaFiguresStatus({ timeZone: LA, timeZoneFrom: "meta", dayBasis: DAY_BASIS }, months), { ok: true });
  assert.equal(metaFiguresStatus({ timeZone: LA, timeZoneFrom: null, dayBasis: DAY_BASIS }, months).ok, false);
  assert.equal(metaFiguresStatus({ timeZone: null, timeZoneFrom: "meta", dayBasis: DAY_BASIS }, months).ok, false);
  assert.equal(metaFiguresStatus({ timeZone: "Not/AZone", timeZoneFrom: "meta", dayBasis: DAY_BASIS }, months).ok, false);
  // Older data on the account's own days: the earlier rule stays, with a hint that Sync now rebuilds it.
  const old = metaFiguresStatus({ timeZone: LA, timeZoneFrom: "meta", dayBasis: null }, months);
  assert.equal(old.ok, false);
  assert.match(!old.ok ? old.reason : "", /doesn't keep Arizona time[\s\S]*Sync now rebuilds/);
  assert.deepEqual(metaFiguresStatus({ timeZone: LA, timeZoneFrom: "meta" }, ["2026-07"]), { ok: true }, "old summer data still lines up");
  assert.deepEqual(metaFiguresStatus({ timeZone: "America/Phoenix", timeZoneFrom: "meta" }, months), { ok: true });
});
