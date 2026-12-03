// Keeps a Jobber migration going while nobody has the dashboard open (Settings > Jobber migration).
// Background functions may run for 15 minutes: this one asks the site to do one short step after another
// until the run finishes or pauses, or time is nearly up (the scheduled watcher starts it again).
import { createHmac } from "node:crypto";

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-jobber-step").digest("hex");
  if (req.headers.get("x-ryze-key") !== key) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const started = Date.now();
  let quiet = 0;
  while (Date.now() - started < 14 * 60_000) {
    const res = await fetch(`${base}/api/public/jobber-step`, { method: "POST", headers: { "x-ryze-key": key } }).catch(() => null);
    const json = res?.ok ? ((await res.json().catch(() => ({}))) as { active?: boolean }) : {};
    if (res?.ok && !json.active) return;
    if (!res?.ok && ++quiet > 10) return;
    await new Promise((r) => setTimeout(r, 500));
  }
};
