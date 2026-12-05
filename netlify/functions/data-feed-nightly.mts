// Nightly at 2 AM Arizona time (09:00 UTC): sends the six data-export tables to the CFO's Google Sheet (Settings > Data export).
// Scheduled functions only get 30 seconds, so this just starts the background worker, which may run for 15 minutes.
import { createHmac } from "node:crypto";

export default async () => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-data-feed").digest("hex");
  const base = process.env.URL ?? "https://ryzeos.net";
  const res = await fetch(`${base}/.netlify/functions/data-feed-background`, { method: "POST", headers: { "x-ryze-key": key } }).catch(() => null);
  console.log("data feed started", res?.status);
};

export const config = { schedule: "0 9 * * *" };
