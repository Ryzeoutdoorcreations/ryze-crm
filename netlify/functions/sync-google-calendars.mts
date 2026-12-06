// Every 5 minutes: staff Google Calendars both ways (src/lib/google-calendar.ts). RyzeOS work goes to each person's
// "RyzeOS" Google calendar, and their Google busy times block that time in RyzeOS.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.GOOGLE_CALENDAR_CLIENT_ID) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/google-calendar/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("google-calendar", res.status, await res.text());
};

export const config = { schedule: "*/5 * * * *" };
