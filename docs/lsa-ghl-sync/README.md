# LSA leads → GoHighLevel (off by default)

Ports Boundless Media's `lsa_to_ghl.py` into RyzeOS (TypeScript, `src/lib/lsa-ghl/`). It uses the **same Google Ads
sign-in** as the Google Ads + LSA connection (`src/lib/google-ads.ts`); there is no second Google connection, and the
Google Calendar connection is untouched. Nico's setup steps (developer token, Desktop OAuth client, refresh-token
script, cron, `lsa_sync_state.json`) are **not** used.

## What it does
1. Reads `local_services_lead` created since the last good run minus 1 hour. First run: no backfill (the script took
   2 days); a backfill must be asked for with `days`. Read-only `SELECT` only.
2. Skips leads already handled (table `LsaGhlSync`), `WIPED_OUT` / `DISABLED`, and leads with no phone and no email.
   Waits until a lead is 15 minutes old (settle time) so the existing LSA → GoHighLevel path makes its contact first.
3. Reads `local_services_lead_conversation` for the rest (optional).
4. Per lead, after claiming it in `LsaGhlSync` under a one-run-at-a-time lock:
   - looks the phone and email up in GoHighLevel (duplicate search). **Already there → nothing is changed on that
     contact** (status `exists_in_ghl`): no tags, so no tag-triggered workflow or text. Phone and email on two different
     contacts → `needs_review`, nothing sent.
   - otherwise `POST /contacts/upsert` **without tags and without the "LSA Lead" placeholder name** (GoHighLevel's
     upsert replaces all tags and overwrites fields if the contact turns out to exist). If upsert says it wasn't new,
     it stops there (`exists_in_ghl`).
   - new contact only: additive `POST /contacts/{id}/tags` (`lsa lead`, `google lsa`, `ryze` + `lsa <type>`, unchanged),
     `POST /contacts/{id}/notes`, and `POST /opportunities/` if a pipeline + stage are set.
   - each step is saved, so a retry resumes after the last finished one. 429 → waits 2/5/15 s and retries. Other errors
     retry next run, up to 5 tries, then `gave_up`. At most 50 leads and 8 minutes per run.

It never creates a RyzeOS customer. GoHighLevel's existing "Contact Created" workflow posts the contact to
`/api/public/highlevel/lead`, whose source detection maps source "Google LSA" to "Google LSA". Certain link for cost per
lead: `LsaGhlSync` rows with `status = synced` and `ghlNew = true` (`lsaLeadId` = `LsaLead.googleId`, `ghlContactId` =
`Customer.ghlContactId`). `exists_in_ghl` rows are not a certain match.

## Off until all of these are true
| What | Where | Default |
|---|---|---|
| `LSA_GHL_SYNC_ENABLED=true` | Netlify env | not set (off) |
| "Send LSA leads to GoHighLevel" switch | Settings › Integrations › Google Ads + LSA (Setting `lsaghl.config`) | off |
| Google Ads connected, account picked, not switched off | same card (from the Google Ads + LSA connection) | not connected |
| `GHL_TOKEN`, `GHL_LOCATION_ID` set; HighLevel not switched off | Netlify env (already used for texting) | — |
| A schedule | **none in this change.** Add later as a Netlify scheduled function calling `runLsaGhlSync({ dryRun: false })` | none |

"Preview last 7 days (sends nothing)" needs only Google connected: it reads Google and counts what would be sent.

## Permissions
- **Google:** OAuth scope `https://www.googleapis.com/auth/adwords` (the Google Ads connection's existing sign-in);
  Google Ads API enabled with **Explorer** access or higher in the Cloud project that owns the OAuth client; the
  signed-in Google user needs at least read access to the LSA / Google Ads account (call recording URLs need read access
  to the account that owns the campaign). No developer token.
- **GoHighLevel Private Integration token** (existing `GHL_TOKEN`): `contacts.write` (upsert + notes),
  `contacts.readonly`; `opportunities.write` only if a pipeline + stage are set. Check the token's scopes before enabling.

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

## Still needs checking in the live GoHighLevel before enabling (not guessed)
- How LSA leads reach GoHighLevel today, and how fast. If that path can take longer than the 15-minute settle time,
  both could create a contact for the same person (only if the location allows duplicate contacts).
- Which workflows fire on "Contact Created" or "Contact Tag Added = lsa lead", and whether either texts the customer.
  A new contact made by this sync gets its tags a moment after it's created, so a "Contact Created" workflow that
  filters on the lsa tags may not see them.
- The location's "Allow duplicate contacts" setting and its phone/email priority (upsert follows it).
- Whether any workflow fires on "Note Added" (keeps `existingContact` at "skip"; "note" stays unavailable in Settings).
- The token has contacts.readonly, contacts.write (and opportunities.write only if a pipeline is used).

## Tests
`npm run test:lsa` — fixtures in `src/lib/lsa-ghl/__tests__/fixtures` (made-up leads, 555 numbers, example.com).
No Google, GoHighLevel or database calls.
