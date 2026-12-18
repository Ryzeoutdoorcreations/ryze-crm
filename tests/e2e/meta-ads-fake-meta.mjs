// Stand-in for Meta's Graph API (ad accounts + insights). Test data only; no real accounts.
// Mode file /tmp/e2e-meta/mode: "ok" (default), "fail-page2" (second insights page errors), or "version-warning" (the
// account-total reply carries an X-Ad-Api-Version-Warning header, with the fake token and a line break in it, to prove it's masked).
// Every reply says facebook-api-version: v27.0, as Meta documents.
// Logs every request (method, url, whether a Bearer header came, whether a token was in the URL) to /tmp/e2e-meta/requests.json.
import http from "node:http";
import fs from "node:fs";
fs.mkdirSync("/tmp/e2e-meta", { recursive: true });
const log = [];
let extra = {};
const send = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json", "facebook-api-version": "v27.0", ...extra }); res.end(JSON.stringify(body)); };
const acctA = { account_id: "1111111111", id: "act_1111111111", name: "Test Account A", currency: "USD", timezone_name: "America/Phoenix", account_status: 1 };
const acctB = { account_id: "2222222222", id: "act_2222222222", name: "Test Account B", currency: "USD", timezone_name: "America/Los_Angeles", account_status: 1 };
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const mode = fs.existsSync("/tmp/e2e-meta/mode") ? fs.readFileSync("/tmp/e2e-meta/mode", "utf8").trim() : "ok";
  extra = mode === "version-warning" && u.searchParams.get("level") === "account"
    ? { "x-ad-api-version-warning": "The call was upgraded to v28.0 fake-test-token\t(see changelog)" } : {};
  log.push({ method: req.method, path: u.pathname, params: Object.fromEntries(u.searchParams), bearer: /^Bearer /.test(req.headers.authorization ?? ""), tokenInUrl: u.searchParams.has("access_token") });
  fs.writeFileSync("/tmp/e2e-meta/requests.json", JSON.stringify(log, null, 1));
  if (req.method !== "GET") return send(res, 405, { error: { message: "read only", code: 100 } });
  if (req.headers.authorization !== "Bearer fake-test-token") return send(res, 400, { error: { message: "Invalid OAuth access token", code: 190 } });
  if (u.pathname === "/me/adaccounts") return send(res, 200, { data: [acctA, acctB], paging: { cursors: { before: "a", after: "b" } } });
  if (u.pathname === "/act_1111111111") return send(res, 200, acctA);
  if (u.pathname === "/act_1111111111/insights") {
    const { since, until } = JSON.parse(u.searchParams.get("time_range"));
    const after = u.searchParams.get("after");
    if (after === "p2" && mode === "fail-page2") return send(res, 500, { error: { message: "Please retry", code: 2 } });
    // Hourly figures (breakdowns=hourly_stats_aggregated_by_advertiser_time_zone), as RyzeOS asks since 2026-12-18:
    // "Turf leads" $10/day and "Boundless V2" $5/day, each spread over 24 hours in cents (remainder on the first hours);
    // the account's hours are their sum and the daily account total is $15, so every day is confirmed.
    const H = "hourly_stats_aggregated_by_advertiser_time_zone";
    const label = (h) => `${String(h).padStart(2, "0")}:00:00 - ${String(h).padStart(2, "0")}:59:59`;
    const cents = (total, h) => Math.floor(total / 24) + (h < total % 24 ? 1 : 0);
    const usd = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
    const hourly = u.searchParams.get("breakdowns") === H;
    if (u.searchParams.get("level") === "account") {
      const rows = [];
      for (let d = since; d <= until; d = addDays(d, 1)) {
        if (!hourly) { rows.push({ spend: "15.00", date_start: d, date_stop: d, account_currency: "USD" }); continue; }
        for (let h = 0; h < 24; h++) rows.push({ spend: usd(cents(1000, h) + cents(500, h)), date_start: d, date_stop: d, account_currency: "USD", [H]: label(h) });
      }
      return send(res, 200, { data: rows });
    }
    if (!hourly) return send(res, 400, { error: { message: "fake Meta: campaign spend is only served by the hour", code: 100 } });
    const rows = [];
    // Page 1: "Turf leads"; page 2 (after=p2): "Boundless V2".
    for (let d = since; d <= until; d = addDays(d, 1)) for (let h = 0; h < 24; h++) rows.push(after
      ? { campaign_id: "c2", campaign_name: "Boundless V2", objective: "OUTCOME_LEADS", spend: usd(cents(500, h)), impressions: "4", clicks: "0", date_start: d, date_stop: d, account_currency: "USD", [H]: label(h) }
      : { campaign_id: "c1", campaign_name: "Turf leads", objective: "OUTCOME_LEADS", spend: usd(cents(1000, h)), impressions: "8", clicks: "0", date_start: d, date_stop: d, account_currency: "USD", [H]: label(h) });
    return send(res, 200, after ? { data: rows, paging: { cursors: { after: "end" } } } : { data: rows, paging: { cursors: { after: "p2" }, next: "https://graph.facebook.com/next" } });
  }
  if (u.pathname.startsWith("/act_2222222222")) return send(res, 500, { error: { message: "account B must never be read", code: 1 } });
  return send(res, 404, { error: { message: "unknown path", code: 803 } });
}).listen(4556, "127.0.0.1", () => console.log("fake Meta on :4556"));
