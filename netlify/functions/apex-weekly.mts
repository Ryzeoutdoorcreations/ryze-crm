// Every Tuesday at 5:00 PM Arizona (Wednesday 00:00 UTC; Arizona has no daylight saving): freeze the official Apex weekly
// scorecard (Apex manual v1.0, David 2026-12-20). Internal only: it stores the snapshot and sends nothing.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.AUTH_SECRET) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET).update("ryze-apex").digest("hex");
  const res = await fetch(`${base}/api/public/apex/freeze`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("apex weekly", res.status, await res.text().catch(() => ""));
};

export const config = { schedule: "0 0 * * 3" };
