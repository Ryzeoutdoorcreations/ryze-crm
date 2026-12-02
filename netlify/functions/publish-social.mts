// Every 5 minutes: posts what's due on the Social calendar to Instagram (src/lib/instagram.ts).
// It calls the site's own endpoint with the same key as the automations run.
import { createHmac } from "node:crypto";

export default async () => {
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/social-publish`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("social", res.status, await res.text());
};

export const config = { schedule: "*/5 * * * *" };
