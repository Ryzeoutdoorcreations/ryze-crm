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
    // Account-level totals: $15/day, matching the two campaigns ($10 + $5), so every day is confirmed.
    if (u.searchParams.get("level") === "account") {
      const totals = [];
      for (let d = since; d <= until; d = addDays(d, 1)) totals.push({ spend: "15.00", date_start: d, date_stop: d, account_currency: "USD" });
      return send(res, 200, { data: totals });
    }
    const rows = [];
    // $10/day for "Turf leads" on page 1, $5/day for "Boundless V2" on page 2.
    for (let d = since; d <= until; d = addDays(d, 1)) rows.push(after
      ? { campaign_id: "c2", campaign_name: "Boundless V2", objective: "OUTCOME_LEADS", spend: "5.00", impressions: "100", clicks: "3", date_start: d, date_stop: d, account_currency: "USD" }
      : { campaign_id: "c1", campaign_name: "Turf leads", objective: "OUTCOME_LEADS", spend: "10.00", impressions: "200", clicks: "4", date_start: d, date_stop: d, account_currency: "USD" });
    return send(res, 200, after ? { data: rows, paging: { cursors: { after: "end" } } } : { data: rows, paging: { cursors: { after: "p2" }, next: "https://graph.facebook.com/next" } });
  }
  if (u.pathname.startsWith("/act_2222222222")) return send(res, 500, { error: { message: "account B must never be read", code: 1 } });
  return send(res, 404, { error: { message: "unknown path", code: 803 } });
}).listen(4556, "127.0.0.1", () => console.log("fake Meta on :4556"));
