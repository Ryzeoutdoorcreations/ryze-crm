// Every 15 minutes: the day-before "please confirm your appointment" texts/emails (9 AM, and again 12:30 PM with no answer),
// the reps' morning appointment summary (6:30 AM, src/lib/rep-alerts.ts) and calendar task reminders (src/lib/task-alerts.ts).
// The times live in Settings > Automations; this just checks what's due. Same key as the hourly automations.
import { createHmac } from "node:crypto";

export default async () => {
  const base = process.env.URL ?? "https://ryzecrm.netlify.app";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/automations?only=confirmations`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("appointment confirmations", res.status, await res.text());
};

export const config = { schedule: "*/15 * * * *" };
