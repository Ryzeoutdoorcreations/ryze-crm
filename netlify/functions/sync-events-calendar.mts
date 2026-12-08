// Every 10 minutes: new, moved and cancelled events on the events team's Google calendar show up in RyzeOS Events
// (src/lib/events-google.ts). Does nothing until a manager connects the calendar in Events → Google calendar.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.GOOGLE_CALENDAR_CLIENT_ID) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/events-google/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("events-calendar", res.status, await res.text());
};

export const config = { schedule: "*/10 * * * *" };
