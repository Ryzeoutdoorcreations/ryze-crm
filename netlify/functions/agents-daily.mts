// Every day at 6:00 AM Arizona time (13:00 UTC; Arizona has no daylight saving): the daily APEX and ATLAS reports
// (David 2026-12-19). Hands off to the background worker; agents that are off, over budget, stopped or whose numbers
// haven't changed are skipped there and logged in the run log.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.AUTH_SECRET) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET).update("ryze-agents").digest("hex");
  const res = await fetch(`${base}/.netlify/functions/agents-run-background`, { method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": key }, body: JSON.stringify({ trigger: "schedule" }) });
  console.log("agents daily", res.status);
};

export const config = { schedule: "0 13 * * *" };
