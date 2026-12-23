// Every 2 minutes: "meeting starts in 10 minutes" alerts, ending video meetings everyone left, and picking up finished
// recordings and transcripts (src/lib/meetings.ts, src/lib/meetings-recap.ts).
import { createHmac } from "node:crypto";

export default async () => {
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-meetings").digest("hex");
  const res = await fetch(`${base}/api/public/meetings?step=sweep`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("meetings", res.status, await res.text());
};

export const config = { schedule: "*/2 * * * *" };
