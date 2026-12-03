// Every 10 minutes: if a Jobber migration is running, make sure the background worker is on it.
// (Cheap when nothing is running: the worker asks once and stops.)
import { createHmac } from "node:crypto";

export default async () => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-jobber-step").digest("hex");
  const base = process.env.URL ?? "https://ryzeos.net";
  await fetch(`${base}/.netlify/functions/jobber-migrate-background`, { method: "POST", headers: { "x-ryze-key": key } }).catch(() => {});
};

export const config = { schedule: "*/10 * * * *" };
