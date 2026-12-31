# LSA leads → GoHighLevel: review mode (off by default)

Ports Boundless Media's `lsa_to_ghl.py` into RyzeOS (`src/lib/lsa-ghl/`). It uses the same Google Ads sign-in as the
Google Ads + LSA connection (`src/lib/google-ads.ts`). Nico's setup steps (developer token, Desktop OAuth client,
refresh-token script, cron, `lsa_sync_state.json`) are not used.

## Current state: review only, GoHighLevel writes are OFF in code
After David's reviews (2026-12-17) nothing writes to GoHighLevel: `WRITE_MODE = "off"` in `server.ts` (a code change,
not a setting, turns it on). Reasons: no Idempotency-Key for creating contacts; the duplicate lookup isn't atomic with a
create; upsert replaces tags and overwrites fields; whether re-adding a tag re-fires a workflow is unknown. So the app
can't prove that a contact is its own or that a retried write is safe.

A run (only when everything below is on and the Owner presses **Check now**; there is no schedule) reads Google, waits until each lead is 15+ minutes old, looks
it up in GoHighLevel (full contact lookup by phone and by email, read only) and in RyzeOS customers (read only), and
records one of:
- `in_ghl`: exactly one GoHighLevel contact has this phone/email. Left unchanged. Not a certain match (household
  phones), and only true at the moment of the lookup.
  Since 2026-12-18 the lookup is GoHighLevel's full contact lookup (`GET /contacts/lookup`, `Version: v3`,
  `contacts.readonly`), once by phone (E.164) and once by email, reading every page (20 per page, up to 100). It returns
  every contact whose primary or additional phone/email matches, so two or more contacts sharing a value (duplicates
  already in GoHighLevel) → `needs_review` "N GoHighLevel contacts share this phone/email". More than 100 → review.
  An answer without a `contacts` list throws (never read as "none"). The older one-result duplicate search is no
  longer used. This detects duplicates that exist; it does not make a later create safe (nothing ties a lookup to a
  create, and staff still add LSA leads by hand, per Nico 2026-12-18).
- `missing_in_ghl`: not in GoHighLevel. Listed for a person.
- `needs_review`: phone and email on two different contacts; not in GoHighLevel but already a RyzeOS customer; Google's
  lead time unreadable; a GoHighLevel lookup answer that can't be read; a failed lead Google no longer returns; ANY
  GoHighLevel progress already on the row from an earlier attempt (contact id, owned, tags/note added, write in flight),
  in every mode: stored state is never continued or taken as proof a contact is ours; or (write path only) a write that
  may or may not have been saved.
- `skipped` (wiped out / disabled / no phone or email; a failed lead that later becomes one of these is skipped too, or
  sent to review if it has progress on record), `failed` (retried), `gave_up` (5 failed tries), `resolved` (a person).
Settings › Integrations › Google Ads + LSA shows the counts and the latest 20 items needing a look (LSA lead id + reason;
no contact details are stored in `LsaGhlSync`). For each, the Owner can **Save note**, **Done** (→ `resolved`) or
**Check again** (→ `failed`, so the next read-only check looks it up again). These write only RyzeOS; the person's
columns (`reviewNote`, `reviewedById`, `reviewedAt`) and the history table are never written by the sync, so a run can't
overwrite a note. Every action (`lsaGhlReview` in `server.ts`) is refused, with nothing saved, unless:
- the account the page was loaded under (sent with the form) is still the connected Google Ads account, checked inside
  the transaction with the `googleads.config` row share-locked, so an account switch waits for the action to commit;
- the lead exists for that account (rows are keyed by account + lead id; nothing assumes Google lead ids are unique
  across accounts). The list, counts and actions show only that account; other accounts' rows are kept, counted apart;
- the row's `updatedAt` equals the version the page showed (any change since, by a run, another person or another tab,
  means "look again"; the action always moves the version forward, even within the same millisecond);
- the status allows it (nothing is changed while a run holds the lead).
Each saved action also appends a row to `LsaGhlReviewEvent` (who, action, note, status before/after) in the same
transaction, so earlier notes and decisions are kept; the card shows the latest five per lead. A database error during
an action rolls everything back and shows "nothing was saved" instead of an error page.

## Per-account run state and coverage (2026-12-18)
Lead rows, "already handled", the stale sweep and failed-lead re-reads are all per Google Ads account. Each account has
its own start time and record of what was checked, `lsaghl.coverage.<account>` = `{ from, to }`: every LSA lead
created in that window was looked at by a complete run (no failures, nothing unreadable, nothing lost or left over).
A run that overlaps the previous window extends it; one with a gap starts it over. The old global `lsaghl.cursor` and
`lsaghl.lastRun` keys are never read, so a newly connected account starts with no coverage: its first run reads only the
hour before it runs, and the card says so ("Not checked yet…"). Nothing is inferred from an inherited start date. The
last-run summary is per account too (`lsaghl.lastRun.<account>`). The run lock stays shared on purpose: it only makes
runs take turns. Coverage assumes Google returns every lead in the window (all result pages are read).

## How review mode is kept from writing (2026-12-18)
1. `server.ts` doesn't import `ghlCreateContact` / `ghlAddTags` / `ghlAddNote`; its GoHighLevel client is
   `lookupOnly(...)`, whose create/tags/note throw before any request.
2. `runSync` wraps the client in `lookupOnly` unless `writeMode` is exactly `"create_new"`.
3. `write()` refuses outside `create_new` before it marks anything in flight.
4. Any stored progress → `needs_review` before GoHighLevel is called at all (closes F1: a failed row with an owned
   contact used to get tags + a note in review mode).

Safety that holds in every mode (tested): one run at a time (lease lock); each lead claimed in the database before
anything is done (10 simultaneous claims on Postgres → exactly one wins); rows a dead run left `pending` are swept after
60 minutes (write in flight → `needs_review`, otherwise retried) and failed leads are re-read from Google by id, so a
lead can't fall out of the time window and be lost; first run doesn't backfill; ≤ 50 leads and ≤ 8 minutes per run.
Added 2026-12-18: the sweep only touches this Google account's rows; failed leads are re-read least recently tried
first and every run handles leads oldest first, so retries can't be starved; the lock is renewed before each lead and a
run that lost it stops; a run that lost a lead's claim (swept and taken by a newer run) changes nothing more on that row,
counts it as `lost`, and doesn't move the start time; unreadable Google rows are counted and keep the start time put.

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
| `GHL_LSA_READONLY_TOKEN` (or, if not set, the texting `GHL_TOKEN`) and `GHL_LOCATION_ID`; HighLevel not switched off | Netlify env | read-only token not set |
| A schedule | **none.** Netlify scheduled functions stop at 30 s, so a schedule would need a background function or a smaller budget | none |

"Preview last 7 days (sends nothing)" needs only Google connected: it reads Google and counts what would be checked.

**Check now** (Owner only, Settings › Integrations, greyed out until every row above is on) runs one real review run:
Google read, GoHighLevel lookups, RyzeOS customer lookup, results saved in `LsaGhlSync`. Nothing is written to
GoHighLevel. One press checks at most 15 leads within about 18 seconds (one Netlify request); the rest wait for the next
press. The first press for an account only looks at the hour before it (no backfill).

## Permissions
- **Google:** OAuth scope `https://www.googleapis.com/auth/adwords` (the Google Ads connection's existing sign-in);
  Google Ads API enabled with **Explorer** access or higher in the Cloud project that owns the OAuth client; the
  signed-in Google user needs at least read access to the LSA / Google Ads account (call recording URLs need read access
  to the account that owns the campaign). No developer token.
- **GoHighLevel Private Integration token:** review mode needs only `contacts.readonly`. Recommended: a separate token
  with only that scope in `GHL_LSA_READONLY_TOKEN`, so GoHighLevel itself refuses any write. If it isn't set, the check
  uses the texting token `GHL_TOKEN` (which can write; the code still never calls a write). The Settings card says which
  token is in use. RyzeOS doesn't create tokens or check their scopes.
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
retry of a possibly-saved write; ambiguous phone/email and RyzeOS-customer cases go to review; Google gets SELECTs only;
no GoHighLevel write from any row state in review mode; a person's status change or note survives every store call.
Assumed, not verified (GoHighLevel/workflows): the duplicate search sees new contacts at once and matches phone formats;
HTTP 4xx means nothing was saved; the duplicate search's "not found" shape is `{}` or `{ contact: null }` (anything else
now throws, a 2xx that isn't a JSON object too); email matching ignores case; the existing LSA path's timing; which workflows text customers; the location setting
(David saw Allow Duplicate Contact off, Email then Phone, 2026-12-17; a UI observation, not proof of API behaviour).

## Tests
- `npm run test:lsa`: 62 tests, fixtures in `src/lib/lsa-ghl/__tests__/fixtures` (made-up leads, 555 numbers,
  example.com). No Google, GoHighLevel or database calls.
- `npm run test:lsa-db`: the real store against a **localhost** Postgres only (refuses any other host): claim races,
  lock renewal/takeover, still-live run after stale recovery, account-scoped sweep, retry order, person decisions/notes,
  a full review-mode run over legacy rows with a fake GoHighLevel (0 writes), and odd GoHighLevel answers (fetch stubbed).

## Migrations
`20261217070000_lsa_ghl_sync` (table, pushed earlier, unchanged), `20261218010000_lsa_ghl_review` (adds columns +
index only), `20261218020000_lsa_ghl_person_review` (adds nullable `reviewNote`, `reviewedById`, `reviewedAt` + an
`(accountId, status, updatedAt)` index) and `20261218030000_lsa_ghl_review_history` (new table `LsaGhlReviewEvent` +
index) and `20261218040000_lsa_ghl_per_account` (swaps the unique index on `lsaLeadId` for one on `(accountId, lsaLeadId)`;
no data changes). None has been applied to the live database.
