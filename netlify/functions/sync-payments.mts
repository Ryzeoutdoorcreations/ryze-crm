// Every 5 minutes: records card payments, voids and refunds made through the Patriot Payments gateway (src/lib/patriot.ts).
// Customers coming back from the pay page and the gateway's webhook usually get there first; this catches the rest.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.PATRIOT_SOURCE_KEY) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/patriot/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("patriot", res.status, await res.text());
};

export const config = { schedule: "*/5 * * * *" };
