/* eslint-disable @typescript-eslint/no-require-imports */
// Meta ad spend end to end, LOCAL ONLY: dev server on :3000 with META_ADS_TEST_BASE=http://127.0.0.1:4556, META_ADS_SYNC_ENABLED=true,
// META_ADS_ACCESS_TOKEN=fake-test-token, a local database seeded with owner@example.test + tests/e2e/meta-ads-seed.sql, and
// tests/e2e/meta-ads-fake-meta.mjs running. Run on 2026-12-17 (Phoenix) for the dollar amounts below.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execSync } = require("node:child_process");
const BASE = "http://localhost:3000";
const DB = process.env.DATABASE_URL;
const sql = (q) => execSync(`psql "${DB}" -Atc ${JSON.stringify(q)}`).toString().trim();
const reqs = () => JSON.parse(fs.existsSync("/tmp/e2e-meta/requests.json") ? fs.readFileSync("/tmp/e2e-meta/requests.json", "utf8") : "[]");
const submit = async (p, click, re) => { const before = p.url(); await Promise.all([p.waitForURL((u) => u.href !== before && re.test(u.href), { timeout: 120000 }), click()]); };
const flash = (p) => { const u = new URL(p.url()); return u.searchParams.get("ok") || "ERROR " + u.searchParams.get("error"); };
(async () => {
  fs.writeFileSync("/tmp/e2e-meta/mode", "ok");
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("ryze_training_later", String(Date.now() + 864e5)); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", "owner@example.test"); await p.fill("input[name=password]", "Testpass123!");
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120000 }), p.click('button:has-text("Sign in")')]);

  await p.goto(`${BASE}/settings/integrations#metaads`, { timeout: 180000 });
  const card = p.locator("#metaads");
  assert.match(await card.innerText(), /On, pick an ad account/);
  assert.match(await card.innerText(), /META_ADS_ACCESS_TOKEN\s*set/);
  assert.doesNotMatch(await p.content(), /fake-test-token/, "token never in the page");
  assert.equal(reqs().length, 0, "opening Settings doesn't call Meta");
  console.log("1. Card shows token set (never its value), no account picked, no call to Meta on page load");

  await p.click("[data-testid=meta-show-accounts]");
  await p.waitForSelector("text=Test Account B");
  assert.equal(await card.locator("input[type=radio]:checked").count(), 0, "nothing pre-picked");
  await card.locator("label", { hasText: "Test Account A" }).click();
  await submit(p, () => card.locator("button", { hasText: "Use this ad account" }).click(), /ok=/);
  console.log("2. Picked explicitly:", flash(p));
  assert.equal(sql(`select count(*) from "AdSpendDay"`), "0", "picking doesn't pull");
  await card.screenshot({ path: "/tmp/e2e-meta/card-picked.png" });

  await submit(p, () => p.click("[data-testid=meta-sync]"), /ok=|error=/);
  const msg = flash(p); console.log("3. Sync now:", msg);
  assert.match(msg, /\$450\.00 Meta spend, 2026-11-17 to 2026-12-16 \(Arizona days\)\. 30 of 30 days confirmed/);
  assert.equal(sql(`select count(*)||' '||sum(cost) from "AdSpendDay" where platform='meta_ads' and "accountId"='1111111111'`), "60 450.00");
  const cfg = JSON.parse(JSON.parse(sql(`select value from "Setting" where key='metaads.config'`)));
  assert.deepEqual(cfg.synced, [{ from: "2026-11-17", to: "2026-12-16" }]);
  const r = reqs();
  assert.ok(r.every((x) => x.method === "GET" && x.bearer && !x.tokenInUrl), "GET only, token only in the header");
  assert.ok(r.every((x) => !x.path.includes("2222222222")), "account B never read");
  console.log(`4. ${r.length} requests to the fake Meta, all GET with the token in the header only; account B never touched`);
  await card.screenshot({ path: "/tmp/e2e-meta/card-synced.png" });

  // Not used in Reports until the Owner picks the lead source.
  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-12-01&to=2026-12-16`, { timeout: 180000 });
  assert.match(await p.locator("[data-testid=meta-no-source]").innerText(), /not used/);
  const unpicked = (await p.locator("tbody tr", { hasText: "Meta" }).first().innerText()).replace(/\s+/g, " ");
  assert.match(unpicked, /\$999/); assert.doesNotMatch(unpicked, /from Meta/);
  console.log("4b. Before picking a lead source, Meta row uses typed spend:", unpicked);
  await p.goto(`${BASE}/settings/integrations#metaads`);
  await p.locator("[data-testid=meta-lead-source] select").selectOption({ label: "Meta" });
  await submit(p, () => p.locator("[data-testid=meta-lead-source] button").click(), /ok=/);
  console.log("4c.", flash(p));

  // A failed pull changes nothing.
  fs.writeFileSync("/tmp/e2e-meta/mode", "fail-page2");
  await submit(p, () => p.click("[data-testid=meta-sync]"), /error=/);
  console.log("5. Failing pull:", flash(p));
  assert.match(flash(p), /Nothing was changed/);
  assert.equal(sql(`select count(*)||' '||sum(cost) from "AdSpendDay" where platform='meta_ads'`), "60 450.00");
  assert.deepEqual(JSON.parse(JSON.parse(sql(`select value from "Setting" where key='metaads.config'`))).synced, cfg.synced);

  // A version warning from Meta fails the pull, changes nothing, and is shown cleaned with the token masked.
  fs.writeFileSync("/tmp/e2e-meta/mode", "version-warning");
  await submit(p, () => p.click("[data-testid=meta-sync]"), /error=/);
  console.log("5b. Version warning:", flash(p));
  assert.match(flash(p), /version warning/); assert.doesNotMatch(flash(p), /fake-test-token/);
  await p.goto(`${BASE}/settings/integrations#metaads`);
  const vw = await p.locator("[data-testid=meta-version-warning]").innerText();
  console.log("5c. Card:", vw, "|", await p.locator("[data-testid=meta-version]").innerText());
  assert.match(vw, /upgraded to v28\.0/); assert.doesNotMatch(vw, /fake-test-token/);
  assert.doesNotMatch(await p.content(), /fake-test-token/, "token never in the page");
  assert.doesNotMatch(sql(`select value from "Setting" where key='metaads.lastRun'`), /fake-test-token/, "token never saved");
  assert.match(await p.locator("[data-testid=meta-version]").innerText(), /asked for: v27\.0 · Meta said it answered on v27\.0/);
  assert.equal(sql(`select count(*)||' '||sum(cost) from "AdSpendDay" where platform='meta_ads'`), "60 450.00");
  assert.deepEqual(JSON.parse(JSON.parse(sql(`select value from "Setting" where key='metaads.config'`))).synced, cfg.synced);
  await p.locator("#metaads").screenshot({ path: "/tmp/e2e-meta/card-version-warning.png" });
  fs.writeFileSync("/tmp/e2e-meta/mode", "ok");
  await submit(p, () => p.click("[data-testid=meta-sync]"), /ok=/);
  assert.equal(await p.locator("[data-testid=meta-version-warning]").count(), 0, "a clean pull clears the warning");

  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-12-01&to=2026-12-16`, { timeout: 180000 });
  const meta = (await p.locator("tbody tr", { hasText: "Meta" }).first().innerText()).replace(/\s+/g, " ");
  console.log("6. Lead sources, Dec 1-16, Meta:", meta);
  assert.match(meta, /\$240/); assert.match(meta, /from Meta/); assert.match(meta, /typed \$999 not used/);
  assert.match(await p.locator("[data-testid=meta-settling]").innerText(), /may still change/);
  await p.screenshot({ path: "/tmp/e2e-meta/sources.png", fullPage: true });
  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-11-01&to=2026-11-30`);
  const nov = (await p.locator("tbody tr", { hasText: "Meta" }).first().innerText()).replace(/\s+/g, " ");
  assert.doesNotMatch(nov, /from Meta/, "November isn't fully pulled (starts Nov 17), so no Meta numbers for it");
  console.log("7. November (only partly pulled) uses typed spend:", nov);

  await p.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  for (const name of ["Mia Meta", "Max Meta", "Moe Meta"]) {
    const row = (await p.locator("tbody tr", { hasText: name }).first().innerText()).replace(/\s+/g, " ");
    console.log(`8. ${name}:`, row);
    assert.match(row, /Average/); assert.match(row, /Not this lead's own price/);
  }
  // Campaign "Turf leads" $160 (Dec 1-16) for Mia + Max = $80 each; Moe gets what's left of $240 = $80. Adds up to $240.
  for (const name of ["Mia Meta", "Max Meta", "Moe Meta"]) assert.match((await p.locator("tbody tr", { hasText: name }).first().innerText()), /\$80/);
  await p.screenshot({ path: "/tmp/e2e-meta/lead-costs.png", fullPage: true });

  // Zone not confirmed by a Meta pull (e.g. saved before the zone rule): Reports use no Meta figures and say why.
  const cfgNow = JSON.parse(JSON.parse(sql(`select value from "Setting" where key='metaads.config'`)));
  assert.equal(cfgNow.timeZoneFrom, "meta", "a successful pull confirms the zone");
  // Drop timeZoneFrom inside the stored JSON string (no shell-sensitive characters in the SQL).
  sql(`update "Setting" set value=to_jsonb(((value #>> '{}')::jsonb - 'timeZoneFrom')::text) where key='metaads.config'`);
  assert.equal(JSON.parse(JSON.parse(sql(`select value from "Setting" where key='metaads.config'`))).timeZoneFrom, undefined);
  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-12-01&to=2026-12-16`);
  const zf = await p.locator("[data-testid=meta-zone-flag]").innerText();
  const zrow = (await p.locator("tbody tr", { hasText: "Meta" }).first().innerText()).replace(/\s+/g, " ");
  console.log("9. Zone not confirmed:", zf, "|", zrow);
  assert.match(zf, /wasn't confirmed/); assert.match(zrow, /\$999/); assert.doesNotMatch(zrow, /from Meta/);
  await p.screenshot({ path: "/tmp/e2e-meta/zone-flag.png", fullPage: true });
  await p.goto(`${BASE}/reports?tab=leads&period=custom&from=2026-12-01&to=2026-12-16`);
  assert.match(await p.locator("[data-testid=meta-zone-flag]").innerText(), /wasn't confirmed/);
  for (const name of ["Mia Meta", "Max Meta", "Moe Meta"]) assert.doesNotMatch((await p.locator("tbody tr", { hasText: name }).first().innerText()), /Meta spend|Meta's|this campaign's Meta/);
  // Sync now re-reads the zone from Meta and Meta figures come back.
  await p.goto(`${BASE}/settings/integrations#metaads`);
  assert.match(await p.locator("[data-testid=meta-zone-card]").innerText(), /wasn't confirmed/);
  await submit(p, () => p.click("[data-testid=meta-sync]"), /ok=/);
  assert.equal(await p.locator("[data-testid=meta-zone-card]").count(), 0);
  await p.goto(`${BASE}/reports?tab=sources&period=custom&from=2026-12-01&to=2026-12-16`);
  assert.match((await p.locator("tbody tr", { hasText: "Meta" }).first().innerText()), /from Meta/);
  console.log("10. After Sync now the zone is confirmed again and Meta figures are back");

  const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() });
  const pp = await phone.newPage();
  await pp.goto(`${BASE}/settings/integrations#metaads`);
  await pp.locator("#metaads").screenshot({ path: "/tmp/e2e-meta/phone-card.png" });
  await b.close();
  console.log("ALL META E2E CHECKS PASSED");
})().catch((e) => { console.error(e); process.exit(1); });
