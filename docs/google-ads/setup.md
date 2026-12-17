# Google Ads + LSA connection: setup

This connection is read-only. RyzeOS reads Google Ads spend per campaign per day, plus every Local Services (LSA) lead: whether you were charged for it and whether Google credited it back. It never changes anything in Google Ads. The code is in `src/lib/google-ads.ts` and `src/lib/google-ads-core.ts`.

The Google Calendar connection is separate and doesn't change. It keeps its own OAuth client, keys, and its `/api/public/google-calendar/callback` address.

## 1. Google Cloud project

Use the project that will own the Google Ads sign-in. Google ties Google Ads API access to the project that made the OAuth client.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and pick the project from the top bar.
2. Open APIs & Services, then Library. Search **Google Ads API** and click **Enable**.
3. On the Google Ads API page, open the **Overview** tab and apply for **Explorer access**. Approval is usually automatic. Explorer allows 2,880 requests a day on real ad accounts, and one nightly pull uses about 4.
4. Open APIs & Services, then **OAuth consent screen**:
   - If everyone at Ryze uses Google Workspace on the company domain, pick User type **Internal**. Then no Google review is needed.
   - If you pick External, **publish** the app. An app left in "Testing" loses its sign-in after 7 days.
   - Under Data access (scopes), add `https://www.googleapis.com/auth/adwords`.

## 2. OAuth client

1. Open APIs & Services, then **Credentials**. Click **+ Create credentials**, then **OAuth client ID**.
2. Set Application type to **Web application**. Name it **RyzeOS Google Ads**.
3. Under **Authorized redirect URIs**, add this, typed exactly (no trailing slash, no www):
   `https://ryzeos.net/api/public/google-ads/callback`
   The same address is shown with a Copy button on the Google Ads card in Settings > Integrations.
4. Leave Authorized JavaScript origins empty, then click **Create**.

## 3. Netlify environment variables

Go to Site configuration, then Environment variables.

| Name | Value | Needed |
| --- | --- | --- |
| `GOOGLE_ADS_CLIENT_ID` | The Client ID from step 2 | Yes |
| `GOOGLE_ADS_CLIENT_SECRET` | The Client secret from step 2 | Yes |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | An old developer token, if you have one. Google is retiring these and ignores them. | No |
| `GOOGLE_ADS_API_VERSION` | Leave unset (defaults to `v26`). Set it only if Google retires v26. | No |
| `GOOGLE_ADS_REDIRECT_URI` | Leave unset. It's only for a different domain. | No |

Never set `GOOGLE_ADS_TEST_BASE` on Netlify. It exists for local tests only.

After saving the variables, redeploy so the site picks them up.

## 4. Connect (Owner, on a computer)

1. In RyzeOS, open Settings, then Integrations, then the **Google Ads + LSA** card, and click **Connect Google Ads**.
2. Sign in with a Google login that can see the Ryze Google Ads account, then click **Allow**.
3. Pick the account from the list, by the customer ID shown top right in Google Ads. If your access comes through a manager account, type its ID too. Click **Save and pull**.

After that, it runs every night at 3:30 AM Arizona time and pulls the last 30 days again. **Sync now** pulls them right away.

## What the errors mean

The card turns each Google error into a step you can take. The common ones:

| Error | Fix |
| --- | --- |
| Project not approved for real ad accounts | Apply for Explorer access (step 1.3). |
| API not turned on | Enable the Google Ads API (step 1.2) in the same project as the OAuth client. |
| Login can't see this ad account | Connect with a login that has access, or set the manager account ID. |
| Sign-in expired | Click Connect Google Ads again. If the consent screen is in Testing, publish it (step 1.4). |

## Tests

- `npm test` runs the unit tests for queries, read-only checks, parsing, time zones and error messages.
- `tests/e2e/google-ads-connect.cjs`, with `tests/e2e/google-ads-fake-google.mjs`, tests the full flow against a local stand-in for Google: Connect, the callback, a wrong-state refusal, picking an account, the pull, Sync now without doubling, the Calendar callback unchanged, and a check that every call to Google was a read.
