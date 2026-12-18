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
  const gads = (await p.locator("tbody tr").filter({ has: p.locator("td:first-child", { hasText: /^\s*Google Ads\s*$/ }) }).first().innerText()).replace(/\s+/g, " "); assert.match(gads, /\$80/); console.log("2. Dec Google Ads:", gads);
  const meta = await rowText(p, "Meta"); assert.match(meta, /\$200/); assert.match(meta, /\$100/); console.log("3. Dec Meta (typed):", meta);
  assert.match(await p.textContent("body"), /\$43\.75 \(4 charged, 1 credited back\)/);
  const flag = (await p.locator("[data-testid=lsa-credit-flag]").innerText()).replace(/\s+/g, " ");
  assert.match(flag, /estimated \$43\.75/); assert.match(flag, /does not subtract/);
  console.log("4. LSA spend stays Google's $175; average $43.75 (other account's lead not counted); credit flagged as estimate, not subtracted:", flag);
  await p.screenshot({ path: "/tmp/e2e/sources-desktop.png", fullPage: true });

  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-11-01&to=2026-11-30`);
  const nov = await rowText(p, "Google LSA"); assert.match(nov, /\$300/); assert.doesNotMatch(nov, /from Google Ads/);
  console.log("5. Nov (not fully synced) uses typed $300:", nov);

  await p.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  const pat = await rowText(p, "Pat Test"); assert.match(pat, /\$43\.75 avg/); assert.match(pat, /LSA average for the month/); console.log("6.", pat);
  const sam = await rowText(p, "Sam Search"); assert.match(sam, /\$79\.75/); assert.match(sam, /Campaign average/); console.log("7.", sam);
  const mia = await rowText(p, "Mia Meta"); assert.match(mia, /\$100\.00/); assert.match(mia, /Source average/); console.log("8.", mia);
  // One LSA lead, two Google LSA deals: neither deal gets it, both show "?" with no cost.
  const dana = p.locator("tbody tr", { hasText: "Dana Duplicate" }).filter({ hasText: "Google LSA" });
  assert.equal(await dana.count(), 2);
  for (let i = 0; i < 2; i++) { const d = (await dana.nth(i).innerText()).replace(/\s+/g, " "); assert.match(d, /\?/); assert.match(d, /Uncertain/); assert.doesNotMatch(d, /\$\d/); console.log("9.", d); }
  // Marked Google LSA, no lead in Google's records for this account (the other account's lead is ignored).
  const nora = await rowText(p, "Nora NoRecord"); assert.match(nora, /no LSA lead for this customer from Nov 25 to Dec 1[67] \(days after that aren.t pulled yet/); assert.doesNotMatch(nora, /\$\d/); console.log("10.", nora);
  const body = await p.textContent("body");
  assert.match(body, /Google LSA leads not tied to a deal/); assert.match(body, /\(602\) 555-0199/); assert.match(body, /Credited back/);
  const dupLead = (await p.locator("tr", { hasText: "(480) 555-0300" }).innerText()).replace(/\s+/g, " "); assert.match(dupLead, /More than one deal/);
  const miaLead = (await p.locator("tr", { hasText: "(480) 555-0200" }).innerText()).replace(/\s+/g, " "); assert.match(miaLead, /marked Meta, not Google LSA/);
  assert.match((await p.locator("tr", { hasText: "(602) 555-0199" }).innerText()), /No RyzeOS customer/);
  assert.doesNotMatch(body, /Old account/);
  assert.match((await p.locator("tr", { hasText: "(480) 555-0400" }).innerText()), /more than one RyzeOS customer/);
  console.log("11. unmatched leads listed with why:", dupLead, "|", miaLead);
  assert.match(body, /\$324/); assert.match(body, /\$80\.88 each/); assert.match(body, /LSA uncertain/);
  console.log("12. total cost $323.75 shown as $324, $80.88 avg over 4 costed leads (uncertain rows add nothing)");
  await p.screenshot({ path: "/tmp/e2e/leads-desktop.png", fullPage: true });
  const csv = await (await p.request.get(`${BASE}/api/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`)).text();
  assert.match(csv, /Pat Test,2026-12-10,Google LSA,,43\.75,LSA average for the month,PHONE_CALL/); assert.match(csv, /More than one deal could be this lead/);
  console.log("13. spreadsheet has the Lead costs rows and the reasons");
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ph.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  await ph.addCookies(await ctx.cookies());
  const pp = await ph.newPage();
  await pp.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  await pp.screenshot({ path: "/tmp/e2e/leads-phone.png", fullPage: true });
  await b.close();
})().catch((e) => { console.error("FAIL", String(e).slice(0, 1500)); process.exit(1); });
