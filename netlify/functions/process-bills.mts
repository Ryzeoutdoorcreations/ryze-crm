// Every 2 minutes: reads vendor bills that arrived by email and are still waiting (src/lib/inbound-bills.ts).
// Each email is normally read right away; this catches anything that didn't finish.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.RESEND_WEBHOOK_SECRET) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/bills/process`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("bills", res.status, await res.text());
};

export const config = { schedule: "*/2 * * * *" };
