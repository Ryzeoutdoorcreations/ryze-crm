# Meta ad spend in RyzeOS (review branch, OFF by default)

Reads what Meta charged for Facebook / Instagram ads, per campaign per day, from **one ad account the Owner picks**, and
uses it in Reports › Lead sources and Lead costs instead of the typed monthly spend, for months that were fully pulled.
Read only: the only requests are `GET me/adaccounts`, `GET act_<id>` and `GET act_<id>/insights`.

Code: `src/lib/meta-ads-core.ts` (no network or database, tested with fixtures), `src/lib/meta-ads.ts` (server),
`src/lib/meta-ad-spend.ts` (reports), card on Settings › Integrations (`#metaads`). Spend is saved in the existing
`AdSpendDay` table with `platform = "meta_ads"`. **No migration. No schedule.**

## When it runs
Only when ALL of these are true, and only when the Owner presses **Sync now**:
1. Netlify env `META_ADS_SYNC_ENABLED` = `true`
2. Netlify env `META_ADS_ACCESS_TOKEN` is set
3. The "Meta ad spend" switch on Settings › Integrations is on (on unless switched off)
4. An ad account has been picked on that card
5. (For Reports) the lead source Meta spend belongs to has been picked on that card. Until then Meta spend is pulled but
   not used anywhere in Reports, and Reports says so. It is never matched to a lead source by name.

## Rules it follows
- **Account choice is explicit.** The card lists the ad accounts the token can see, with Meta's own names. Nothing is
  picked automatically, even if there is only one. A pull refuses to run if the token can no longer see the picked
  account; it never falls back to another. Picking a different account resets coverage.
- **Arizona days from Meta's hourly figures (David 2026-12-18).** Meta reports in the ad account's time zone (Ryze's
  is America/Los_Angeles, an hour behind Arizona from November to March). So a pull reads spend per campaign per HOUR
  (`breakdowns=hourly_stats_aggregated_by_advertiser_time_zone`, the ad account's clock) and puts each hour on the
  Arizona day it falls in. For Los Angeles in winter only the 11 PM hour moves, to the next Arizona day; in summer
  nothing moves. On clock-change days RyzeOS doesn't need to know how Meta labels the missing or doubled hour: every
  reading of a bucket must land on the same Arizona day. If a clock-change hour could fall on two Arizona days (only
  in zones ahead of Arizona, e.g. New York's missing 2 AM in March) and Meta sends spend for it, that account day is a
  mismatch and both Arizona days stay unconfirmed; the rest of the pull still counts. Zones that aren't a whole number
  of hours from Arizona (India, Newfoundland, Lord Howe in winter…) are refused before any spend is read.
- **All or nothing.** A pull covers the last 30 whole ARIZONA days (ending yesterday in Arizona). It reads the ad
  account's days from the day before that to the day after (never a day that isn't over on Meta's clock), in 8-day
  chunks (4 at a time, each paged with the same cursor rules, 40 pages max per chunk): the account's daily totals, the
  account's hours and the campaigns' hours. Then it replaces those Arizona days and their coverage in one transaction.
  Any error, a row that isn't one day, an hour label that isn't exactly "HH:00:00 - HH:59:59", a spend
  amount that isn't exact dollars and cents (a third decimal is refused, never rounded), a currency other than USD, an
  account with no usable time zone, a "next page" with no cursor, or paging that doesn't finish: nothing is saved,
  coverage unchanged. An hour sent twice (Meta doesn't document how it labels the doubled 1 AM on the fall-back day) is
  counted once and makes only its own account day a mismatch, so one odd day doesn't block the other 29.
- **Only confirmed days count.** Meta's docs don't say whether a day with no spend gets a row, or whether deleted or
  archived campaigns appear in campaign-level rows, so RyzeOS doesn't assume either. An ad-account day checks out only
  when Meta returned the account's own daily total (level=account, no breakdown), the account's hours add up to it to
  the cent, and in every hour the campaign rows add up to the account's figure for that hour. An Arizona day counts as
  synced only when every ad-account day with hours in it checked out. Days Meta returns nothing for stay unconfirmed
  (David's Explorer check 2026-12-18: a no-spend day comes back as empty lists, not a $0 row), as do the Arizona days
  they feed. An Arizona day that needs a day not yet over on Meta's clock is "incomplete": nothing saved for it, it is
  picked up by the next pull. Unconfirmed days' rows are saved but not used, and a re-pull takes back earlier coverage
  for days it can't confirm.
- **Coverage.** A month uses Meta's number only if every day of it (to yesterday) was confirmed. Otherwise the typed
  spend is used and Reports shows a "Meta gap" note. Never both for the same month.
- **One pull at a time.** A lock row (`metaads.lock`) refuses a second Sync now while one runs; a lock older than
  10 minutes (crashed pull) is taken over. The last-pull status records which account it was for.
- **No per-lead price.** Meta reports spend per campaign per day. A Meta lead's cost in Lead costs is always labelled
  "Average: … Not this lead's own price." Leads whose campaign matches a Meta campaign split that campaign's spend in
  the report's days; the other Meta leads split what's left of the source's spend, so the shares add up to the spend
  (rounded down to the cent), never more. Meta deals only match Meta campaigns.
- **Campaign names on deals.** GoHighLevel often puts the platform in front ("Meta · Boundless V2", "meta/boundless v2 /
  ad 3"). For Meta deals only, the campaign text is tried as written and with one leading word "meta" removed, using
  the shared matching rule (equal, or one begins with the other). It counts only when exactly one Meta campaign of that
  month fits. None, several (e.g. "Boundless V2" and "Meta Boundless V2", or "Boundless V2" and "Boundless"), or two
  Meta campaigns with the same name = unmatched: the lead shares what's left of the Meta spend. Google matching is
  unchanged. Other prefixes ("Facebook", "FB", "IG") are not looked past.
- **May still change.** Meta revises the last ~28 days (its Insights best-practices page); Reports flags covered
  months with days that recent, as of the last successful pull.
- **Daily slices.** Every insights request sends `time_increment=1` with `time_range` (singular). It never sends `time_ranges` or
  `date_preset` (Meta ignores `time_increment` when `time_ranges` is used, and its default is `all_days`). Any row that
  isn't exactly one day is refused.
- **API version.** Calls go to v27.0 (Meta's current version, versioning guide checked 2026-12-17). An override in
  `META_GRAPH_API_VERSION` must be exactly `v<NN>.0`, v27.0 or newer; anything else (older versions, `27.0`, `v27`,
  `v27.1`, paths, "latest") turns the card off with a message and no call is made. The Instagram code keeps its own
  version and isn't affected.
- **Version headers.** If any reply carries `x-ad-api-version-warning` (Meta auto-upgraded a retired version), or its
  `facebook-api-version` differs from the version asked, the whole pull is refused and nothing is saved. The warning
  text is cleaned (control characters removed, token masked, 200 characters max) and shown on the card with the
  version asked for and the one Meta said answered. A reply with no `facebook-api-version` header is accepted (the
  stand-in tests don't rely on it); that's an assumption, see Known limits.

## The token (setup steps for David, when approved)
Do these only once the branch is reviewed and approved for deploy.
1. Meta Business Settings › Users › **System users**: add a system user with the **Employee** role (not Admin).
2. On that system user › **Assign assets**: the ad account to report on, with **View performance** only.
   Also add the existing RyzeOS Meta app to the system user.
3. **Generate new token**: pick the RyzeOS app, tick **ads_read only** (no ads_management, no business_management).
   Choose the expiry: 60 days is safer (must be replaced before it lapses), "never" is easier to look after.
4. Netlify › Site configuration › Environment variables › **Add a variable**: key `META_ADS_ACCESS_TOKEN`, tick
   **Contains secret values**, scope **Functions** only, paste the token there. Never paste it in RyzeOS (Social › Connect
   or anywhere else), in chat, in email or in the code.
5. Add `META_ADS_SYNC_ENABLED` = `true` (not secret; scope Functions). Optional `META_GRAPH_API_VERSION` (default v27.0; see API version below). Leave it unset unless moving to a newer version.
6. Redeploy, then Settings › Integrations › Meta ad spend › **Show the ad accounts the token can see…** › pick the
   account by its Meta name and act_ number › **Use this ad account** › **Sync now**.
7. To stop: switch the card off, or set `META_ADS_SYNC_ENABLED` to anything but `true`. To revoke: delete the token in
   Meta Business Settings and the variable in Netlify.

`META_ADS_TEST_BASE` is for local tests only and is ignored in production. Never set it on Netlify.

## Tests
- `npm test` (includes `tests/meta-ads.test.ts`, fixtures in `tests/fixtures/meta-ads/`, mocked Graph API).
- `tests/meta-hourly.test.ts`: hours → Arizona days (winter/summer Los Angeles, both 2026 clock changes, month and
  year edges, New York and Phoenix accounts, refused zones), whole pulls compared with expected totals, missing / extra
  / duplicate hours, hours vs daily total, empty days, incomplete days, chunked requests. Synthetic Graph stand-in:
  `tests/meta-hourly-fake.ts`.
- Local database only: `tests/integration/meta-ads-db.test.ts` (locks, coverage, failed pulls, account switch, lead
  source pick, shares, Los Angeles winter account end to end in Reports; run command in its header).
- Local end to end: `tests/e2e/meta-ads.cjs` with `tests/e2e/meta-ads-fake-meta.mjs` and `tests/e2e/meta-ads-seed.sql`
  against a local database (instructions at the top of the script). Never against the live database.

## Known limits
- **Time zones.** Data saved by the hourly pull is marked `dayBasis: "arizona-hourly"` in `metaads.config`; Reports
  use it whatever the ad account's zone, as long as the zone was saved by a successful Meta pull
  (`timeZoneFrom: "meta"`) and is real. Data saved before (on the ad account's own days, no marker) keeps the earlier
  rule (same as Google's, c780a86): used only if the zone keeps Arizona's clock for the whole period, otherwise typed
  spend and a reason ending "Sync now rebuilds Meta's days in Arizona time". The first hourly pull drops all older
  coverage once (it was counted on other days), so after deploy Meta coverage restarts from that pull's 30 days; a
  month is used only once every day of it has been confirmed. If Meta reports a different zone than the one saved,
  coverage is dropped again. An unknown zone is refused everywhere.
- **Hourly breakdown is only spot-checked.** Meta documents the hourly breakdown but not that spend is complete per
  hour. David's Explorer checks (2026-12-18, account level: Dec 10 and Nov 30 2026, 24 hours summing exactly to the
  daily total; Mar 31 2025 empty) are why it is used, and every day is still checked against the daily total. The
  campaign-level hourly request has not been run live yet: if Meta refused that combination, the pull would fail and
  save nothing. Hourly insights reach back about 13 months, which is more than the 30-day window needs.
- **Pull time.** Hourly rows are ~24× the daily ones (31 days × 24 hours × active campaigns). Chunks run 4 at a time
  to keep Sync now short, but the first live pull's duration is unmeasured.
- **Secret masking.** Saved/shown error text has the real token value masked wherever it appears, plus anything shaped
  like a Meta token (EAA…), `access_token=…` and `Bearer …`. Any other secret in another format would not be masked.
- **Unconfirmed zero days.** Meta returns nothing for a no-spend day (David's check), so a month with any day of no
  Meta spend at all stays on typed spend. That's deliberate (David 2026-12-18: leave empty days unconfirmed).
- **v27 contract (not verifiable, 2026-12-18).** Fixtures match the v27 Ad Account Insights field types David checked
  (spend numeric string; date_start/date_stop, account_currency, objective strings; level; time_increment; time_range
  since/until). The public reference pages that load show older versions (Insights examples v24.0, Ad Account v20.0),
  so they don't prove v27. They say: account_id numeric string, name/currency/timezone_name string, account_status
  unsigned int32, spend is an estimate; campaign_id/campaign_name/impressions/clicks without types; paging only via the
  general Graph guide. Nothing public says whether days or campaigns with no delivery get rows, so RyzeOS never assumes
  it (a day counts only with Meta's own account total). The code also accepts spend as a JSON number.

## Not done (follow-ups)
- No nightly schedule (would be a Netlify scheduled function like `sync-google-ads.mts`).
- Per-lead ad tagging (Meta lead ad_id on GHL contacts) so a lead can be tied to its exact ad; still averages only.
- No `appsecret_proof` (optional hardening; needs the app secret, which this branch doesn't use).
- Only USD ad accounts.
