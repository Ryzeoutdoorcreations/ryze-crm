/**
 * Google sends people back here after they allow RyzeOS to use their calendar (must match the redirect URI in the
 * Google Cloud OAuth client). Public, because from the iPhone app the sign-in opens in Safari, where they may not be
 * signed in to RyzeOS; the signed state says who is connecting.
 */
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { gcalFinishConnect, gcalReady, gcalUserFromState, syncGoogleCalendarFor } from "@/lib/google-calendar";
import { eventsGcalFinishConnect, eventsGcalUserFromState, syncEventsCalendar } from "@/lib/events-google";

export const maxDuration = 26;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A small page for when they finished in Safari (iPhone app) or another browser without a RyzeOS sign-in. */
function page(ok: boolean, title: string, body: string) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{font-family:-apple-system,system-ui,sans-serif;background:#f8fafc;color:#0f172a;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px;max-width:420px;width:100%;text-align:center}
.icon{font-size:48px}h1{font-size:22px;margin:12px 0 8px}p{color:#475569;line-height:1.5;margin:8px 0}
a{display:inline-block;margin-top:16px;background:#6d28d9;color:#fff;text-decoration:none;font-weight:600;padding:14px 22px;border-radius:14px}</style></head>
<body><div class="card"><div class="icon">${ok ? "✅" : "⚠️"}</div><h1>${esc(title)}</h1><p>${esc(body)}</p>
${ok ? "<p><b>Using the RyzeOS iPhone or iPad app?</b> Just switch back to it.</p>" : ""}<a href="/account#google-calendar">Open RyzeOS</a></div></body></html>`;
  return new NextResponse(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const session = await getSession();
  const done = (ok: boolean, title: string, body: string) => session
    ? NextResponse.redirect(new URL(`/account?${ok ? "ok" : "error"}=${encodeURIComponent(ok ? body : `${title}. ${body}`)}#google-calendar`, req.url))
    : page(ok, title, body);

  if (!(await gcalReady())) return done(false, "Google Calendar isn't set up", "Ask the Owner to finish the Google Calendar setup in RyzeOS.");
  // Events → Google calendar uses the same Google sign-in page and comes back here too.
  const eventsUserId = await eventsGcalUserFromState(url.searchParams.get("state") ?? "");
  if (eventsUserId) return eventsCalendar(req, eventsUserId, url.searchParams.get("code"), url.searchParams.get("error"), !!session);
  if (url.searchParams.get("error")) return done(false, "Not connected", url.searchParams.get("error") === "access_denied" ? "You pressed Cancel, so nothing was connected." : `Google said: ${url.searchParams.get("error")}.`);
  const userId = await gcalUserFromState(url.searchParams.get("state") ?? "");
  const code = url.searchParams.get("code");
  if (!userId || !code) return done(false, "That link was too old", "Go back to My account in RyzeOS and tap Connect Google Calendar again.");
  const user = await db.user.findUnique({ where: { id: userId }, select: { active: true, deletedAt: true } });
  if (!user?.active || user.deletedAt) return done(false, "Not connected", "That RyzeOS login isn't active.");
  try {
    const r = await gcalFinishConnect(userId, code);
    await audit(userId, "integration", "google_calendar", "connect", { googleEmail: r.googleEmail, push: r.push, pull: r.pull });
    // A first quick pass so things show up right away; the rest follows within 5 minutes.
    await syncGoogleCalendarFor(userId, Date.now() + 12_000).catch(() => null);
    const what = r.push && r.pull ? "Your RyzeOS work is going onto a \"RyzeOS\" calendar in Google, and your Google busy times now block that time in RyzeOS."
      : r.push ? "Your RyzeOS work is going onto a \"RyzeOS\" calendar in Google. (You didn't allow reading your busy times, so those won't block RyzeOS.)"
      : "Your Google busy times now block that time in RyzeOS. (You didn't allow making the RyzeOS calendar, so nothing is sent to Google.)";
    return done(true, "Google Calendar connected", `${r.googleEmail ? `Connected ${r.googleEmail}. ` : ""}${what}`);
  } catch (e) {
    return done(false, "Not connected", (e as Error).message);
  }
}

/** Finishes connecting the events team's Google calendar, then pulls its events in right away. */
async function eventsCalendar(req: Request, userId: string, code: string | null, error: string | null, signedIn: boolean) {
  const done = (ok: boolean, title: string, body: string) => signedIn
    ? NextResponse.redirect(new URL(`/events/google?${ok ? "ok" : "error"}=${encodeURIComponent(ok ? body : `${title}. ${body}`)}`, req.url))
    : page(ok, title, body);
  if (error) return done(false, "Not connected", error === "access_denied" ? "You pressed Cancel, so nothing was connected." : `Google said: ${error}.`);
  if (!code) return done(false, "That link was too old", "Go back to Events → Google calendar in RyzeOS and tap Connect again.");
  const user = await db.user.findUnique({ where: { id: userId }, select: { active: true, deletedAt: true } });
  if (!user?.active || user.deletedAt) return done(false, "Not connected", "That RyzeOS login isn't active.");
  try {
    const r = await eventsGcalFinishConnect(userId, code);
    await audit(userId, "integration", "events_google_calendar", "connect", { googleEmail: r.googleEmail });
    const s = await syncEventsCalendar().catch(() => null);
    const got = s && !s.error ? ` First pull: ${s.added} new, ${s.linked} matched to events already in RyzeOS.` : s?.error ? ` ${s.error}` : "";
    return done(true, "Events calendar connected", `${r.googleEmail ? `Connected ${r.googleEmail}.` : "Connected."}${got}`);
  } catch (e) {
    return done(false, "Not connected", (e as Error).message);
  }
}
