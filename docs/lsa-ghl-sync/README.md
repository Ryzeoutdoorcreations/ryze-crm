# LSA leads → GoHighLevel (off by default)

Ports Boundless Media's `lsa_to_ghl.py` into RyzeOS (TypeScript, `src/lib/lsa-ghl/`). It uses the **same Google Ads
sign-in** as the Google Ads + LSA connection (`src/lib/google-ads.ts`); there is no second Google connection, and the
Google Calendar connection is untouched. Nico's setup steps (developer token, Desktop OAuth client, refresh-token
script, cron, `lsa_sync_state.json`) are **not** used.

## What it does (same logic as the script)
1. Reads `local_services_lead` created since the last good run minus 1 hour (first run: 2 days). Read-only `SELECT` only.
2. Skips leads already handled (table `LsaGhlSync`), `WIPED_OUT` / `DISABLED` leads, and leads with no phone and no email.
3. Reads `local_services_lead_conversation` for the rest (calls: length + recording link; messages: text). Optional.
4. GoHighLevel: `POST /contacts/upsert` (source `Google LSA`; tags `lsa lead`, `google lsa`, `ryze` + `lsa phone call` /
   `lsa message` / `lsa booking`, unchanged because workflows trigger on them), `POST /contacts/{id}/notes`, and
   `POST /opportunities/` only for a new contact when a pipeline + stage are set.
5. Each lead is claimed in `LsaGhlSync` before sending, so two runs can't send it twice. Failures retry next run; the
   start time only moves forward when nothing failed.

It never creates a RyzeOS customer. GoHighLevel's existing "Contact Created" workflow posts the contact to
`/api/public/highlevel/lead`, which already reads the `lsa` tags as source "Google LSA". The LSA lead stays linked:
`LsaGhlSync.lsaLeadId` = `LsaLead.googleId` (charged / credited) and `LsaGhlSync.ghlContactId` = `Customer.ghlContactId`
(`lsaLeadsForCustomer()`).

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

## Risks to check before enabling
- LSA leads already reach GoHighLevel today (noted 2026-12-07). If GoHighLevel's own LSA connection keeps running, this
  sync adds tags to the same contact, and a workflow triggered by "tag added = lsa lead" may text the customer twice.
  Turn one of them off, or make the workflow ignore contacts that already have the tag.
- GoHighLevel `429` (rate limit) is not retried within a run; the lead is marked failed and retried next run.

## Tests
`npm run test:lsa` — fixtures in `src/lib/lsa-ghl/__tests__/fixtures` (made-up leads, 555 numbers, example.com).
No Google, GoHighLevel or database calls.
