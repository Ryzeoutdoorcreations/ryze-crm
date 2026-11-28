// Hourly trigger for the CRM's automations (Settings > Automations). Netlify runs this on a schedule;
// it calls the site's own endpoint with a key derived from AUTH_SECRET.
import { createHmac } from "node:crypto";

export default async () => {
  const base = process.env.URL ?? "https://ryzecrm.netlify.app";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/automations`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("automations", res.status, await res.text());
};

export const config = { schedule: "@hourly" };
