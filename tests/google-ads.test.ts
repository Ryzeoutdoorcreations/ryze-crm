// Google Ads + LSA connection: queries, parsing, dates and messages (src/lib/google-ads-core.ts).
// Run: npx tsx --test tests/google-ads.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GOOGLE_ADS_SCOPE, LSA_SOURCE, ADS_SOURCE, assertReadOnlyQuery, authorizeUrl, customerQuery, googleAdsErrorMessage, idFromResource, localToUtc,
  lsaQuery, microsToDollars, normCustomerId, parseLsaRows, parseSpendRows, phoneKey, showCustomerId, spendQuery, syncWindow,
} from "../src/lib/google-ads-core";

test("sign-in link asks only for Google Ads, offline, with the exact redirect URI", () => {
  const u = new URL(authorizeUrl({ clientId: "cid", redirectUri: "https://ryzeos.net/api/public/google-ads/callback", state: "s1", loginHint: "o@x.test" }));
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(u.searchParams.get("scope"), GOOGLE_ADS_SCOPE);
  assert.equal(u.searchParams.get("scope"), "https://www.googleapis.com/auth/adwords");
  assert.equal(u.searchParams.get("redirect_uri"), "https://ryzeos.net/api/public/google-ads/callback");
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("state"), "s1");
});

test("every query RyzeOS sends is a SELECT; anything else is refused", () => {
  for (const q of [customerQuery(), spendQuery("2026-11-18", "2026-12-17"), lsaQuery("2026-11-18")]) assert.equal(assertReadOnlyQuery(q), q);
  assert.throws(() => assertReadOnlyQuery("MUTATE campaign SET status = PAUSED"));
  assert.throws(() => assertReadOnlyQuery("  delete from x"));
});

test("dates are checked before they go into a query", () => {
  assert.match(spendQuery("2026-11-18", "2026-12-17"), /BETWEEN '2026-11-18' AND '2026-12-17'/);
  assert.match(lsaQuery("2026-11-18"), />= '2026-11-18 00:00:00'/);
  assert.throws(() => spendQuery("2026-11-18' OR 1=1 --", "2026-12-17"));
  assert.throws(() => lsaQuery("yesterday"));
});

test("customer IDs", () => {
  assert.equal(normCustomerId("123-456-7890"), "1234567890");
  assert.equal(normCustomerId("customers/1234567890".split("/").pop()), "1234567890");
  assert.equal(normCustomerId("12345"), "");
  assert.equal(normCustomerId(undefined), "");
  assert.equal(showCustomerId("1234567890"), "123-456-7890");
});

test("money comes in millionths", () => {
  assert.equal(microsToDollars("45670000"), 45.67);
  assert.equal(microsToDollars("1234"), 0);
  assert.equal(microsToDollars(undefined), 0);
  assert.equal(microsToDollars("99995000"), 100);
});

test("spend rows: LSA by channel or by campaigns that produced LSA leads", () => {
  const rows = parseSpendRows([
    { segments: { date: "2026-12-15" }, campaign: { id: "11", name: "LSA Phoenix", advertisingChannelType: "LOCAL_SERVICES" }, metrics: { costMicros: "120000000", clicks: "0", impressions: "0" } },
    { segments: { date: "2026-12-15" }, campaign: { id: "22", name: "Local Services (PMax)", advertisingChannelType: "PERFORMANCE_MAX" }, metrics: { costMicros: "60000000" } },
    { segments: { date: "2026-12-15" }, campaign: { id: "33", name: "Search - Turf", advertisingChannelType: "SEARCH" }, metrics: { costMicros: "33330000", clicks: "12", impressions: "400", conversions: 2.5 } },
    { segments: {}, campaign: { id: "44" } },
  ], new Set(["22"]));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.sourceName), [LSA_SOURCE, LSA_SOURCE, ADS_SOURCE]);
  assert.deepEqual(rows.map((r) => r.cost), [120, 60, 33.33]);
  assert.equal(rows[2].clicks, 12);
  assert.equal(rows[2].conversions, 2.5);
});

test("LSA leads: charged, credited, contact, campaign, Arizona time", () => {
  const [a, b] = parseLsaRows([
    { localServicesLead: { id: "901", leadType: "PHONE_CALL", leadStatus: "ACTIVE", leadCharged: true, creationDateTime: "2026-12-15 09:30:00",
      creditDetails: { creditState: "CREDITED", creditStateLastUpdateDateTime: "2026-12-16 08:00:00" },
      contactDetails: { phoneNumber: "+1 480-555-0101", consumerName: "Pat Doe" }, campaign: "customers/1234567890/campaigns/11", categoryId: "xcat:service_area_business_landscaper" } },
    { localServicesLead: { id: "902", leadType: "MESSAGE", leadCharged: false, creationDateTime: "2026-12-16 23:59:59", creditDetails: { creditState: "UNSPECIFIED" }, contactDetails: { email: "x@y.test" } } },
    { localServicesLead: { leadType: "MESSAGE" } },
  ], "America/Phoenix");
  assert.equal(a.googleId, "901");
  assert.equal(a.charged, true);
  assert.equal(a.creditState, "CREDITED");
  assert.equal(a.campaignId, "11");
  assert.equal(a.phone, "+1 480-555-0101");
  assert.equal(a.name, "Pat Doe");
  assert.equal(a.receivedAt.toISOString(), "2026-12-15T16:30:00.000Z"); // Arizona is UTC-7 all year
  assert.equal(a.creditUpdatedAt?.toISOString(), "2026-12-16T15:00:00.000Z");
  assert.equal(b.charged, false);
  assert.equal(b.creditState, null);
  assert.equal(b.campaignId, null);
  assert.equal(b.receivedAt.toISOString(), "2026-12-17T06:59:59.000Z");
});

test("time zones with daylight saving, and unknown zones", () => {
  assert.equal(localToUtc("2026-07-01 12:00:00", "America/New_York").toISOString(), "2026-07-01T16:00:00.000Z");
  assert.equal(localToUtc("2026-01-15 12:00:00", "America/New_York").toISOString(), "2026-01-15T17:00:00.000Z");
  // One rule for unknown zones: refuse, never fall back to UTC or Arizona.
  assert.throws(() => localToUtc("2026-01-15 12:00:00", "Not/AZone"), /Unknown time zone/);
});

test("nightly window is the last 30 days in the account's time zone", () => {
  // 03:30 UTC on Dec 17 is still Dec 16 in Arizona.
  assert.deepEqual(syncWindow(new Date("2026-12-17T03:30:00Z"), "America/Phoenix"), { from: "2026-11-17", to: "2026-12-16" });
  assert.deepEqual(syncWindow(new Date("2026-12-17T10:30:00Z"), "America/Phoenix"), { from: "2026-11-18", to: "2026-12-17" });
});

test("phone matching uses the last 10 digits", () => {
  assert.equal(phoneKey("+1 (480) 555-0101"), "4805550101");
  assert.equal(phoneKey("480.555.0101"), "4805550101");
  assert.equal(phoneKey("555-0101"), "");
  assert.equal(phoneKey(null), "");
});

test("resource names", () => {
  assert.equal(idFromResource("customers/1/campaigns/77"), "77");
  assert.equal(idFromResource(undefined), null);
});

test("Google errors become steps the Owner can take", () => {
  assert.match(googleAdsErrorMessage(403, { error: { details: [{ errors: [{ errorCode: { authorizationError: "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION" } }] }] } }), /Explorer access/);
  assert.match(googleAdsErrorMessage(403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }), /Enable/);
  assert.match(googleAdsErrorMessage(403, { error: { details: [{ errors: [{ errorCode: { authorizationError: "USER_PERMISSION_DENIED" } }] }] } }), /can't see this ad account/);
  assert.match(googleAdsErrorMessage(401, {}), /Connect Google Ads again/);
  assert.match(googleAdsErrorMessage(500, { error: { message: "Internal error" } }), /Google Ads said: Internal error/);
});
