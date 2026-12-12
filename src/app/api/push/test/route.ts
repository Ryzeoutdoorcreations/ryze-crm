/**
 * "Send me a test" on the Messages notifications card: sends one notification to every device the signed-in person
 * has, and says in plain words what happened (so a missing Apple key or an old phone address is obvious).
 */
import { getSession } from "@/lib/auth";
import { apnsReasonText } from "@/lib/apns";
import { logReport, pushTo } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST() {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const r = await pushTo([s.user.id], () => ({ title: "RyzeOS test", body: "Notifications work on this device 👍", url: "/messages", tag: "push-test" }));
  await logReport([s.user.id], "test", "Send me a test", r);
  const lines: string[] = [];
  if (r.appDevices) {
    if (r.appSent) lines.push(`Sent to the RyzeOS app on ${r.appSent} phone${r.appSent === 1 ? "" : "s"}/iPad${r.appSent === 1 ? "" : "s"}.`);
    if (r.appFailed.length) lines.push(r.appFailed[0] === "missing Apple push key" ? apnsReasonText("MissingKeys") : apnsReasonText(r.appFailed[0].includes(" ") ? `KeyError: ${r.appFailed[0]}` : r.appFailed[0]));
  }
  if (r.webDevices) lines.push(r.webSent ? `Sent to ${r.webSent} browser${r.webSent === 1 ? "" : "s"} or Home Screen app${r.webSent === 1 ? "" : "s"}.` : "Your browser notifications didn't go through. Tap Turn off, then Turn on notifications again.");
  if (!r.appDevices && !r.webDevices) lines.push("RyzeOS has no device saved for you, so there's nowhere to send it. In the RyzeOS app, tap Turn on notifications (or allow RyzeOS in iPhone Settings > Notifications), then try again.");
  const ok = r.appSent + r.webSent > 0;
  return Response.json({ ok, message: lines.join(" ") + (r.appSent + r.webSent > 0 ? (r.appSent ? " If nothing showed up on your phone, check Focus / Do Not Disturb and iPhone Settings > Notifications > RyzeOS." : " If nothing showed up, check this computer's notification settings for your browser.") : "") });
}
