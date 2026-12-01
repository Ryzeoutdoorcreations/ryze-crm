// Every 2 minutes: copies new customer texts from GoHighLevel into RyzeOS (src/lib/customer-texts.ts) and sends
// "nobody answered" reminders. Replies usually arrive instantly through the GoHighLevel workflow; this catches the rest.
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.GHL_TOKEN) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/highlevel/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("texts", res.status, await res.text());
};

export const config = { schedule: "*/2 * * * *" };
