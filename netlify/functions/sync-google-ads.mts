// Every night at 3:30 AM Arizona time (10:30 UTC): Google Ads spend and LSA leads for the last 30 days, read only
// (src/lib/google-ads.ts). Google keeps adjusting recent days and LSA credits, so the whole window is read again.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.GOOGLE_ADS_CLIENT_ID) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/google-ads/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("google-ads", res.status, await res.text());
};

export const config = { schedule: "30 10 * * *" };
