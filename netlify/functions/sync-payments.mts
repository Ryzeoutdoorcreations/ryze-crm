// Every 5 minutes: records card payments and refunds made in Hyfin (src/lib/hyfin.ts). Hyfin's webhook usually gets
// there first; this catches anything it missed.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.HYFIN_API_TOKEN) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/hyfin/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("hyfin", res.status, await res.text());
};

export const config = { schedule: "*/5 * * * *" };
