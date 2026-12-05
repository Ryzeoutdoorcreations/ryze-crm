// Background worker for the nightly Google Sheet feed (started by data-feed-nightly.mts).
// Asks the site for one table at a time, so no single request runs into the normal time limit.
import { createHmac } from "node:crypto";

const TABLES = ["leads", "quotes", "jobs", "invoices", "payments", "customers"];

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-data-feed").digest("hex");
  if (req.headers.get("x-ryze-key") !== key) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  for (const [i, table] of TABLES.entries()) {
    const res = await fetch(`${base}/api/public/data-feed?table=${table}${i === 0 ? "&fresh=1" : ""}`, { method: "POST", headers: { "x-ryze-key": key } }).catch((e) => {
      console.error("data feed", table, e);
      return null;
    });
    console.log("data feed", table, res?.status, res ? await res.text().catch(() => "") : "");
  }
};
