/* eslint-disable @typescript-eslint/no-require-imports */
// Run with RyzeOS dev server on :3000 after tests/e2e/google-ads-connect.cjs (synced spend + LSA leads in the local DB) and tests/e2e/lead-costs-seed.sql.
// Lead sources uses synced Google spend (typed box for uncovered months); Lead costs lists each lead with LSA as an average.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const BASE = "http://localhost:3000";
const rowText = async (p, first) => (await p.locator("tbody tr", { hasText: first }).first().innerText()).replace(/\s+/g, " ");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", "owner@example.test"); await p.fill("input[name=password]", "Testpass123!");
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120000 }), p.click('button:has-text("Sign in")')]);

  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-12-01&to=2026-12-16`, { timeout: 180000 });
  const lsa = await rowText(p, "Google LSA");
  assert.match(lsa, /\$175 /); assert.doesNotMatch(lsa, /\$88/); assert.match(lsa, /from Google Ads/); assert.match(lsa, /typed \$500(\.00)? not used/);
  console.log("1. Dec Google LSA:", lsa);
  const gads = await rowText(p, "Google Ads"); assert.match(gads, /\$80/); console.log("2. Dec Google Ads:", gads);
  const meta = await rowText(p, "Meta"); assert.match(meta, /\$200/); assert.match(meta, /\$100/); console.log("3. Dec Meta (typed):", meta);
  assert.match(await p.textContent("body"), /\$87\.50 \(2 charged, 1 credited back\)/);
  const flag = (await p.locator("[data-testid=lsa-credit-flag]").innerText()).replace(/\s+/g, " ");
  assert.match(flag, /estimated \$87\.50/); assert.match(flag, /does not subtract/);
  console.log("4. LSA spend stays Google's $175; average $87.50; credit flagged as estimate, not subtracted:", flag);
  await p.screenshot({ path: "/tmp/e2e/sources-desktop.png", fullPage: true });

  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-11-01&to=2026-11-30`);
  const nov = await rowText(p, "Google LSA"); assert.match(nov, /\$300/); assert.doesNotMatch(nov, /from Google Ads/);
  console.log("5. Nov (not fully synced) uses typed $300:", nov);

  await p.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  const pat = await rowText(p, "Pat Test"); assert.match(pat, /\$87\.50 avg/); assert.match(pat, /LSA average for the month/); console.log("6.", pat);
  const sam = await rowText(p, "Sam Search"); assert.match(sam, /\$79\.75/); assert.match(sam, /Campaign average/); console.log("7.", sam);
  const mia = await rowText(p, "Mia Meta"); assert.match(mia, /\$100\.00/); assert.match(mia, /Source average/); console.log("8.", mia);
  const body = await p.textContent("body");
  assert.match(body, /In Google LSA, not in RyzeOS/); assert.match(body, /\(602\) 555-0199/); assert.match(body, /Credited back/);
  assert.match(body, /\$367/);
  console.log("9. unmatched LSA leads listed; total cost $367.25");
  await p.screenshot({ path: "/tmp/e2e/leads-desktop.png", fullPage: true });
  const csv = await (await p.request.get(`${BASE}/api/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`)).text();
  assert.match(csv, /Pat Test,2026-12-10,Google LSA,,87\.5,LSA average for the month,PHONE_CALL/);
  console.log("10. spreadsheet has the Lead costs rows");
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ph.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  await ph.addCookies(await ctx.cookies());
  const pp = await ph.newPage();
  await pp.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  await pp.screenshot({ path: "/tmp/e2e/leads-phone.png", fullPage: true });
  await b.close();
})().catch((e) => { console.error("FAIL", String(e).slice(0, 1500)); process.exit(1); });
