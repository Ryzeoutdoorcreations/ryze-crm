/* eslint-disable @typescript-eslint/no-require-imports */
// Run with RyzeOS dev server on :3000 (GOOGLE_ADS_TEST_BASE=http://127.0.0.1:4555, fake GOOGLE_ADS_CLIENT_ID/SECRET, owner@example.test seeded)
// and tests/e2e/google-ads-fake-google.mjs running. Needs a customer with phone (480) 555-0101 for the phone match.
// End-to-end: Owner connects Google Ads through the callback, picks an account, data lands; Calendar callback untouched.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const BASE = "http://localhost:3000";
const flash = async (p) => { const u = new URL(p.url()); return u.searchParams.get("ok") || ("ERROR " + u.searchParams.get("error")); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill('input[name=email]', "owner@example.test");
  await p.fill('input[name=password]', "Testpass123!");
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120000 }), p.click('button:has-text("Sign in")')]);
  await p.goto(`${BASE}/settings/integrations#googleads`, { timeout: 180000 });
  const redirectText = await p.locator('[data-testid=gads-redirect]').textContent();
  assert.equal(redirectText, "http://localhost:3000/api/public/google-ads/callback");
  console.log("1. card shows redirect URI:", redirectText);
  // Connect: RyzeOS sends us to Google. Capture where, without going there.
  const resp = await p.request.get(`${BASE}/api/google-ads/connect`, { maxRedirects: 0 });
  assert.equal(resp.status(), 307);
  const to = new URL(resp.headers()["location"]);
  assert.equal(to.host, "accounts.google.com");
  assert.equal(to.searchParams.get("scope"), "https://www.googleapis.com/auth/adwords");
  assert.equal(to.searchParams.get("redirect_uri"), redirectText);
  console.log("2. Connect sends to Google with adwords scope and the exact redirect URI");
  // A wrong state is refused.
  await p.goto(`${BASE}/api/public/google-ads/callback?code=good-code&state=wrong`);
  assert.match(await flash(p), /old or opened in another browser/);
  console.log("3. callback refuses a wrong state");
  // Google comes back with the right state (cookie set by the request above, shared with the page).
  const r2 = await p.request.get(`${BASE}/api/google-ads/connect`, { maxRedirects: 0 });
  const state = new URL(r2.headers()["location"]).searchParams.get("state");
  await p.goto(`${BASE}/api/public/google-ads/callback?code=good-code&state=${state}`);
  const body = await flash(p);
  assert.match(body, /Connected as ads-owner@example.test\. Now pick which Google Ads account/);
  console.log("4. callback connected; asked to pick from 2 accounts");
  await p.selectOption('[data-testid=gads-account] select[name=customerId]', "1234567890");
  await Promise.all([p.waitForURL(/Pulled|pull(ed)?%20|didn/, { timeout: 120000 }), p.click('[data-testid=gads-account] button')]);
  const after = await flash(p);
  assert.match(after, /Pulled \$254\.75 spend and 3 LSA leads/);
  console.log("5. Save and pull: $254.75 spend, 3 LSA leads");
  await p.locator("#googleads").scrollIntoViewIfNeeded();
  await p.locator("#googleads").screenshot({ path: "/tmp/e2e/card-desktop.png" });
  // Sync now again: same totals (window replaced, not doubled).
  await Promise.all([p.waitForURL(/up%20to%20date|error=/, { timeout: 120000 }), p.click('[data-testid=gads-sync]')]);
  assert.match(await flash(p), /up to date: \$254\.75 spend and 3 LSA leads/);
  console.log("6. Sync now again: totals unchanged (no doubling)");
  // Phone size.
  const ph = await b.newPage({ viewport: { width: 390, height: 844 } });
  await ph.context().addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  await ph.context().addCookies(await ctx.cookies());
  await ph.goto(`${BASE}/settings/integrations#googleads`);
  await ph.locator("#googleads").screenshot({ path: "/tmp/e2e/card-phone.png" });
  // Calendar callback still answers the way it did (no Calendar keys here).
  await p.goto(`${BASE}/api/public/google-calendar/callback?code=x&state=y`);
  assert.match(await p.textContent("body"), /Google Calendar isn't set up/);
  console.log("7. Calendar callback unchanged");
  // Every call to Google was a read.
  const reqs = JSON.parse(fs.readFileSync("/tmp/e2e/requests.json", "utf8"));
  for (const r of reqs.filter((r) => r.url !== "/token")) {
    assert.ok((r.method === "GET" && r.url.endsWith("customers:listAccessibleCustomers")) || (r.method === "POST" && /googleAds:search$/.test(r.url) && /^SELECT /.test(JSON.parse(r.body).query)), `unexpected call ${r.method} ${r.url}`);
    assert.ok(r.auth);
    assert.equal(r.devToken, null);
  }
  console.log(`8. all ${reqs.length - reqs.filter((r) => r.url === "/token").length} Google Ads calls were listAccessibleCustomers or SELECT searches`);
  await b.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
