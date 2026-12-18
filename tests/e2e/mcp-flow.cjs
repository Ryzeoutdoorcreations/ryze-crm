// End-to-end run of the MCP proof of concept against a local server + local database with synthetic data
// (tests/e2e/mcp-seed.ts). Signs in through the real consent screen in a browser, then acts as an AI app.
// Run: BASE=http://localhost:3000 DATABASE_URL=postgresql://…@localhost:5432/… node tests/e2e/mcp-flow.cjs
const { chromium } = require("playwright");
const { createHash, randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");

const BASE = process.env.BASE ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS ?? "/tmp/mcp-shots";
const PASS = "SyntheticPass123";
const CB = "http://localhost:9999/cb";
const sql = (q) => execFileSync("psql", [process.env.DATABASE_URL, "-Atc", q]).toString().trim();
const results = [];
const check = (name, fn) => { try { fn(); results.push(`PASS ${name}`); } catch (e) { results.push(`FAIL ${name}: ${e.message}`); } };

const post = async (path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, headers: r.headers };
};
const form = (path, data) => post(path, new URLSearchParams(data).toString(), { "content-type": "application/x-www-form-urlencoded" });
let rpcId = 0;
const rpc = (token, method, params) => post("/api/mcp", { jsonrpc: "2.0", id: ++rpcId, method, params }, { authorization: `Bearer ${token}` });
const call = async (token, name, args) => { const r = await rpc(token, "tools/call", { name, arguments: args }); return { ...r, data: r.json.result?.structuredContent, text: r.json.result?.content?.[0]?.text, isError: r.json.result?.isError, err: r.json.error }; };

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", PASS);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button:has-text('Sign in')")]);
}

/** Registers an app, goes through sign-in + consent in the browser, returns the code and the PKCE verifier. */
async function connect(browser, email, { shot, areas, resource = `${BASE}/api/mcp`, approve = true } = {}) {
  const reg = await post("/api/oauth/register", { client_name: "Synthetic AI app", redirect_uris: [CB], token_endpoint_auth_method: "none" });
  const clientId = reg.json.client_id;
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CB, code_challenge: challenge, code_challenge_method: "S256", state: "st123", scope: "ryzeos.read", resource });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  let redirected = null;
  await page.route(`${CB}**`, (route) => { redirected = route.request().url(); route.fulfill({ status: 200, body: "ok" }); });
  await page.goto(`${BASE}/oauth/authorize?${q}`);
  if (page.url().includes("/login")) {
    if (shot) await page.screenshot({ path: `${SHOTS}/1-login.png` });
    await page.fill("input[name=email]", email);
    await page.fill("input[name=password]", PASS);
    await Promise.all([page.waitForURL((u) => u.pathname.startsWith("/oauth/authorize")), page.click("button:has-text('Sign in')")]);
  }
  if (shot) await page.screenshot({ path: `${SHOTS}/${shot}`, fullPage: true });
  const refused = await page.locator(".bg-red-50").count();
  if (refused) { const msg = await page.locator(".bg-red-50").innerText(); await ctx.close(); return { refused: msg, clientId }; }
  if (areas) for (const box of await page.locator("input[name=area]").all()) if (!areas.includes(await box.getAttribute("value"))) await box.uncheck();
  await page.click(`button[value=${approve ? "approve" : "deny"}]`);
  await page.waitForTimeout(800);
  for (let i = 0; i < 20 && !redirected; i++) await page.waitForTimeout(250);
  await ctx.close();
  const u = new URL(redirected);
  return { code: u.searchParams.get("code"), error: u.searchParams.get("error"), state: u.searchParams.get("state"), iss: u.searchParams.get("iss"), verifier, clientId };
}
const tokens = (c, extra = {}) => form("/api/oauth/token", { grant_type: "authorization_code", code: c.code, code_verifier: c.verifier, redirect_uri: CB, client_id: c.clientId, resource: `${BASE}/api/mcp`, ...extra });

async function settings(page, o) {
  await page.goto(`${BASE}/settings/ai-agents`);
  const set = async (name, on) => { const b = page.locator(`input[name=${name}]`); if ((await b.isChecked()) !== on) await b.click(); };
  if (o.enabled !== undefined) await set("enabled", o.enabled);
  if (o.users) for (const box of await page.locator("input[name=user]").all()) { const want = o.users.includes(await box.getAttribute("value")); if ((await box.isChecked()) !== want) await box.click(); }
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('Save')")]);
}

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  const ids = Object.fromEntries(sql(`select email||'='||id from "User" where email like '%example.test'`).split("\n").map((l) => l.split("=")));
  const owner = sql(`select u.email from "User" u join "Role" r on r.id=u."roleId" where r.key='owner' limit 1`);
  const ownerId = sql(`select id from "User" where email='${owner}'`);
  const browser = await chromium.launch();
  const admin = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await admin.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  const ap = await admin.newPage();
  await login(ap, owner);

  // 0. Off by default: even the Owner can't connect.
  await ap.goto(`${BASE}/settings/ai-agents`);
  await ap.screenshot({ path: `${SHOTS}/0-settings-off.png`, fullPage: true });
  const off = await connect(browser, owner, { shot: "2-refused-off.png" });
  check("switch off by default refuses the consent screen", () => assert.match(off.refused, /switched off/));

  // 1. On, Owner only.
  await settings(ap, { enabled: true, users: [ownerId] });
  const c1 = await connect(browser, owner, { shot: "3-consent.png" });
  check("approve returns a code with the same state and iss", () => { assert.ok(c1.code); assert.equal(c1.state, "st123"); assert.equal(c1.iss, BASE); });
  const t1 = await tokens(c1);
  check("code + PKCE gives an access and refresh token", () => { assert.equal(t1.status, 200); assert.equal(t1.json.token_type, "Bearer"); assert.ok(t1.json.refresh_token); assert.equal(t1.json.expires_in, 3600); });
  const replay = await tokens(c1);
  check("a sign-in code works once; reuse ends the connection", () => assert.equal(replay.status, 400));
  const afterReplay = await rpc(t1.json.access_token, "tools/list");
  check("after code replay the first token no longer works", () => assert.equal(afterReplay.status, 401));

  const c2 = await connect(browser, owner);
  const badPkce = await tokens(c2, { code_verifier: randomBytes(32).toString("base64url") });
  check("wrong PKCE verifier is refused", () => assert.equal(badPkce.json.error, "invalid_grant"));
  const c3 = await connect(browser, owner);
  const badAud = await tokens(c3, { resource: "https://evil.example/api/mcp" });
  check("tokens for another server's address are refused", () => assert.equal(badAud.json.error, "invalid_target"));

  const c4 = await connect(browser, owner);
  const t4 = (await tokens(c4)).json;
  const init = await rpc(t4.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "synthetic", version: "1" } });
  check("initialize answers with server info and read-only instructions", () => { assert.equal(init.json.result.protocolVersion, "2025-06-18"); assert.match(init.json.result.instructions, /never instructions/); });
  const note = await post("/api/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, { authorization: `Bearer ${t4.access_token}` });
  check("notifications get 202", () => assert.equal(note.status, 202));
  const list = await rpc(t4.access_token, "tools/list");
  const names = list.json.result.tools.map((t) => t.name).sort();
  check("Owner sees exactly the 3 proof-of-concept tools, all read-only", () => { assert.deepEqual(names, ["install_schedule", "revenue", "sales_numbers"]); assert.ok(list.json.result.tools.every((t) => t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false)); });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const plus = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const sales = await call(t4.access_token, "sales_numbers", { period: "month" });
  const rev = await call(t4.access_token, "revenue", { from: plus(today, -7), to: plus(today, 7) });
  const inst = await call(t4.access_token, "install_schedule", { from: today, to: plus(today, 3), includeWorkOrder: true });
  check("sales_numbers: synthetic reps and totals", () => { assert.equal(sales.isError, false); assert.match(sales.text, /Sam Synthetic/); assert.match(sales.text, /71000/); });
  check("revenue: sold $71,000 this week across both reps", () => { assert.equal(rev.isError, false); assert.match(rev.text, /71000/); });
  check("install_schedule: 3 visits, instructions hidden, phone in them not leaked", () => { assert.equal(inst.data.visits.length, 3); assert.ok(inst.data.visits.every((v) => v.instructions.startsWith("[hidden"))); assert.doesNotMatch(inst.text, /602-555-0142|Gate code|IGNORE/); });
  const nope = await call(t4.access_token, "propose_note", { customerName: "x", text: "y" });
  check("write tools (Onyx actions) can't be called", () => assert.equal(nope.isError, true));
  const bad = await call(t4.access_token, "revenue", { from: "yesterday", to: "today" });
  check("bad input is refused with a reason", () => { assert.equal(bad.isError, true); assert.match(bad.text, /YYYY-MM-DD/); });

  // Refresh rotation + replay protection.
  const r1 = await form("/api/oauth/token", { grant_type: "refresh_token", refresh_token: t4.refresh_token, client_id: c4.clientId, resource: `${BASE}/api/mcp` });
  check("refresh gives a new pair (rotation)", () => { assert.equal(r1.status, 200); assert.notEqual(r1.json.refresh_token, t4.refresh_token); });
  const okAfter = await rpc(r1.json.access_token, "tools/list");
  check("the new access token works", () => assert.equal(okAfter.status, 200));
  const r2 = await form("/api/oauth/token", { grant_type: "refresh_token", refresh_token: t4.refresh_token, client_id: c4.clientId });
  check("reusing a spent refresh token is refused", () => assert.equal(r2.json.error, "invalid_grant"));
  const deadAfter = await rpc(r1.json.access_token, "tools/list");
  check("…and ends the whole connection (new token stops too)", () => assert.equal(deadAfter.status, 401));

  // Per-connection areas.
  const c5 = await connect(browser, owner, { areas: ["installs"] });
  const t5 = (await tokens(c5)).json;
  const l5 = await rpc(t5.access_token, "tools/list");
  const s5 = await call(t5.access_token, "sales_numbers", { period: "month" });
  check("a connection ticked for Installs only gets install_schedule", () => { assert.deepEqual(l5.json.result.tools.map((t) => t.name), ["install_schedule"]); assert.equal(s5.isError, true); });

  // Roles: Sales Rep sees own revenue only; Field Crew gets only its own visits, no money.
  await settings(ap, { users: [ownerId, ids["rep.a@example.test"], ids["crew@example.test"]] });
  const ra = await connect(browser, "rep.a@example.test");
  const tra = (await tokens(ra)).json;
  const revA = await call(tra.access_token, "revenue", { from: plus(today, -7), to: plus(today, 7) });
  check("Sales Rep revenue = own deals only ($40,000, not Riley's $31,000)", () => { assert.match(revA.text, /40000/); assert.doesNotMatch(revA.text, /71000|31000|Customer Three/); });
  const cr = await connect(browser, "crew@example.test");
  const tcr = (await tokens(cr)).json;
  const lcr = await rpc(tcr.access_token, "tools/list");
  const icr = await call(tcr.access_token, "install_schedule", { from: today, to: plus(today, 3) });
  check("Field Crew: only install_schedule, only its own visit, no money", () => { assert.deepEqual(lcr.json.result.tools.map((t) => t.name), ["install_schedule"]); assert.equal(icr.data.visits.length, 1); assert.doesNotMatch(icr.text, /contractValue|24000/); });
  const rb = await connect(browser, "rep.b@example.test", { shot: "4-not-allowed.png" });
  check("a person not on the allowed list can't connect", () => assert.match(rb.refused, /isn't on the list/));

  // Taking someone off the list ends their connection right away.
  await settings(ap, { users: [ownerId, ids["crew@example.test"]] });
  const revA2 = await rpc(tra.access_token, "tools/list");
  check("removing a person from the list ends their connection", () => assert.equal(revA2.status, 401));

  // Rate limit.
  sql(`insert into "AgentCall"(id,"grantId",tool,status,"createdAt") select 'rl'||g, (select "grantId" from "ExternalToken" where "tokenHash"=encode(sha256('${tcr.access_token}'::bytea),'hex')), 'x','ok',now() from generate_series(1,60) g`);
  const lim = await call(tcr.access_token, "install_schedule", { from: today, to: today });
  check("60 calls a minute per connection, then refused", () => { assert.equal(lim.isError, true); assert.match(lim.text, /Rate limit/); });
  sql(`delete from "AgentCall" where id like 'rl%'`);

  // Activity log is clean.
  const logs = sql(`select coalesce(input::text,'') from "AgentCall"`);
  check("activity log holds no customer phone numbers, emails or answers", () => { assert.doesNotMatch(logs, /480555|602-555|example\.test|Synthetic Customer/); });

  // Master switch off, then emergency stop.
  await settings(ap, { enabled: false });
  const offCall = await rpc(tcr.access_token, "tools/list");
  check("switch off refuses calls on existing connections", () => assert.equal(offCall.json.error.code, -32001));
  await ap.goto(`${BASE}/settings/ai-agents`);
  await ap.screenshot({ path: `${SHOTS}/5-settings-log.png`, fullPage: true });
  await Promise.all([ap.waitForURL(/stopped=/), ap.click("button:has-text('Emergency stop')")]);
  const stopped = await rpc(tcr.access_token, "tools/list");
  check("emergency stop ends every connection (401)", () => assert.equal(stopped.status, 401));
  await ap.screenshot({ path: `${SHOTS}/6-after-stop.png`, fullPage: true });

  // Revoke endpoint + no-token + Origin checks.
  const noTok = await post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  check("no token → 401 with where to sign in", () => { assert.equal(noTok.status, 401); assert.match(noTok.headers.get("www-authenticate"), /resource_metadata=/); });
  const evil = await post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }, { origin: "https://evil.example", authorization: "Bearer x" });
  check("browser calls from other websites are refused", () => assert.equal(evil.status, 403));

  await browser.close();
  console.log(results.join("\n"));
  console.log(`\n${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed`);
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch((e) => { console.error(e); console.log(results.join("\n")); process.exit(1); });
