// Every 10 minutes: updates "Report a bug" statuses from GitHub (fix ready, merged, needs a person) and tells the reporter
// when their bug is fixed (src/lib/bug-reports.ts). Does nothing until GITHUB_BUG_TOKEN is set in Netlify.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.GITHUB_BUG_TOKEN) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/bug-reports/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("bug reports", res.status, await res.text());
};

export const config = { schedule: "*/10 * * * *" };
