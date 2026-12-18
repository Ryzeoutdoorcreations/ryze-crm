# LSA leads → GoHighLevel: review mode (off by default)

Ports Boundless Media's `lsa_to_ghl.py` into RyzeOS (`src/lib/lsa-ghl/`). It uses the same Google Ads sign-in as the
Google Ads + LSA connection (`src/lib/google-ads.ts`). Nico's setup steps (developer token, Desktop OAuth client,
refresh-token script, cron, `lsa_sync_state.json`) are not used.

## Current state: review only, GoHighLevel writes are OFF in code
After David's reviews (2026-12-17) nothing writes to GoHighLevel: `WRITE_MODE = "off"` in `server.ts` (a code change,
not a setting, turns it on). Reasons: no Idempotency-Key for creating contacts; the duplicate lookup isn't atomic with a
create; upsert replaces tags and overwrites fields; whether re-adding a tag re-fires a workflow is unknown. So the app
can't prove that a contact is its own or that a retried write is safe.

A run (when enabled and scheduled, neither is true today) reads Google, waits until each lead is 15+ minutes old, looks
it up in GoHighLevel (duplicate search by phone and by email, read only) and in RyzeOS customers (read only), and
records one of:
- `in_ghl`: some GoHighLevel contact has this phone/email. Left unchanged. Not a certain match (household phones).
- `missing_in_ghl`: not in GoHighLevel. Listed for a person.
- `needs_review`: phone and email on two different contacts; not in GoHighLevel but already a RyzeOS customer; Google's
  lead time unreadable; or (write path only) a write that may or may not have been saved.
- `skipped` (wiped out / disabled / no phone or email), `failed` (retried), `gave_up` (5 failed tries).
Settings › Integrations › Google Ads + LSA shows the counts and the latest 20 items needing a look (LSA lead id + reason;
no contact details are stored in `LsaGhlSync`).

Safety that holds in every mode (tested): one run at a time (lease lock); each lead claimed in the database before
anything is done (10 simultaneous claims on Postgres → exactly one wins); rows a dead run left `pending` are swept after
60 minutes (write in flight → `needs_review`, otherwise retried) and failed leads are re-read from Google by id, so a
lead can't fall out of the time window and be lost; first run doesn't backfill; ≤ 50 leads and ≤ 8 minutes per run.

The write path (`writeMode: "create_new"`) stays in `run.ts` for review and tests only: Create (never upsert), only when
nobody was found in GoHighLevel or RyzeOS; each write (create, tags, note) is marked in flight before the call and
cleared only on a confirmed answer; a timeout/network/5xx answer or a leftover in-flight mark → `needs_review`, never
retried; only explicit rejections (400/401/403/404/409/422/429) count as "nothing saved". Opportunities are removed.

It never creates RyzeOS customers and doesn't touch the GoHighLevel lead webhook or any other intake path.

## Off until all of these are true
| What | Where | Default |
|---|---|---|
| `LSA_GHL_SYNC_ENABLED=true` | Netlify env | not set (off) |
| "Check LSA leads against GoHighLevel" switch | Settings › Integrations › Google Ads + LSA (Setting `lsaghl.config`) | off |
| Google Ads connected, account picked, not switched off | same card (from the Google Ads + LSA connection) | not connected |
| `GHL_TOKEN`, `GHL_LOCATION_ID` set; HighLevel not switched off | Netlify env (already used for texting) | — |
| A schedule | **none.** Netlify scheduled functions stop at 30 s, so a schedule would need a background function or a smaller budget | none |

"Preview last 7 days (sends nothing)" needs only Google connected: it reads Google and counts what would be sent.

## Permissions
- **Google:** OAuth scope `https://www.googleapis.com/auth/adwords` (the Google Ads connection's existing sign-in);
  Google Ads API enabled with **Explorer** access or higher in the Cloud project that owns the OAuth client; the
  signed-in Google user needs at least read access to the LSA / Google Ads account (call recording URLs need read access
  to the account that owns the campaign). No developer token.
- **GoHighLevel Private Integration token** (existing `GHL_TOKEN`): review mode needs only `contacts.readonly`.
  `contacts.write` would only matter if writes were ever enabled. No opportunities scope.

## Google Ads API facts checked 2026-12-17
- Developer tokens were sunset on September 9, 2026; access levels now belong to the Google Cloud project that made the
  OAuth credentials. Sending a token is optional and ignored; a future major version will reject it. Explorer access:
  production accounts, 2,880 operations/day. Sources: [Access levels](https://developers.google.com/google-ads/api/docs/api-policy/access-levels),
  [announcement, Sept 10 2026](https://developers.google.com/ads/blog/posts/2026/09/new-onboarding-experience-for-google-ads-api).
- **No per-lead dollar amount exists in the API.** `local_services_lead` has `lead_charged` (true/false) and
  `credit_details.credit_state` (CREDITED / PENDING) only, and it has no metrics
  ([field list v26](https://developers.google.com/google-ads/api/fields/v26/local_services_lead)). The old Local Services
  API's detailed lead report also had only a charge yes/no, no price ([LSA reporting guide](https://developers.google.com/local-services-ads/guides/reporting)).
  What Google does give: campaign Cost and Conversions (= charged leads), i.e. an **average** cost per lead per
  campaign/day ([LSA → Performance Max pay-per-lead](https://support.google.com/google-ads/answer/17213585)). A forum
  report says refunded LSA leads may still count in Google Ads Cost ([thread, 2023](https://groups.google.com/g/adwords-api/c/Ertvn9wwkS8)),
  so cost per lead in RyzeOS must be labelled an average, and credits handled from `credit_state`.

## Proven vs assumed
Proven by code + tests: no GoHighLevel write in review mode; no double handling of a lead; no lost stranded lead; no
retry of a possibly-saved write; ambiguous phone/email and RyzeOS-customer cases go to review; Google gets SELECTs only.
Assumed, not verified (GoHighLevel/workflows): the duplicate search sees new contacts at once and matches phone formats;
HTTP 4xx means nothing was saved; the existing LSA path's timing; which workflows text customers; the location setting
(David saw Allow Duplicate Contact off, Email then Phone, 2026-12-17; a UI observation, not proof of API behaviour).

## Tests
- `npm run test:lsa`: 28 tests, fixtures in `src/lib/lsa-ghl/__tests__/fixtures` (made-up leads, 555 numbers,
  example.com). No Google, GoHighLevel or database calls.
- `npm run test:lsa-db`: the real store against a **localhost** Postgres only (refuses any other host).

## Migrations
`20261217070000_lsa_ghl_sync` (table, pushed earlier, unchanged) and `20261218010000_lsa_ghl_review` (adds columns +
index only). Neither has been applied to the live database.
