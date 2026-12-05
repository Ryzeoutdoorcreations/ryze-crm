// Every 15 minutes: new and changed invoices, payments, vendor bills, sub pay and commissions go to QuickBooks (src/lib/quickbooks.ts).
import { createHmac } from "node:crypto";

export default async () => {
  if (!process.env.QBO_CLIENT_ID) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
  const res = await fetch(`${base}/api/public/quickbooks/sync`, { method: "POST", headers: { "x-ryze-key": key } });
  console.log("quickbooks", res.status, await res.text());
};

export const config = { schedule: "*/15 * * * *" };
