import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { gcalKeysSet, gcalReady } from "@/lib/google-calendar";
import { DEFAULT_EVENTS_CALENDAR, eventsGcal, eventsGcalAuthorizeUrl, eventsGcalCalendars, isConnected } from "@/lib/events-google";
import { todayAz } from "@/lib/events";
import { eventsGcalDisconnectAction, eventsGcalOptionsAction, eventsGcalSyncNowAction } from "./actions";

const card = "rounded-2xl border border-slate-200 bg-white p-4";
const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;

/** Events → Google calendar: the events team's Google calendar feeds the Events list (David, 2026-12-08). */
export default async function EventsGooglePage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user, perms } = await requireAccess("events", "edit");
  void perms;
  const sp = await searchParams;
  const [c, ready] = await Promise.all([eventsGcal(), gcalReady()]);
  const connected = isConnected(c);
  const [url, cals, linked] = await Promise.all([
    ready ? eventsGcalAuthorizeUrl(user.id) : null,
    connected && ready && !c.needsReconnect ? eventsGcalCalendars().catch(() => null) : null,
    db.event.count({ where: { googleEventId: { not: null }, endDay: { gte: todayAz() } } }),
  ]);
  const ok = connected && !c.needsReconnect && !c.lastError;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/events" className="text-sm text-violet-700 hover:underline">‹ Events</Link>
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Google calendar</h1>
        {connected && <span className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${ok ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`} data-testid="egcal-status">
          <span className={`h-2 w-2 rounded-full ${ok ? "bg-green-500" : "bg-amber-500"}`} />{c.needsReconnect ? "Needs reconnecting" : c.lastError ? "Problem" : "Connected"}</span>}
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className={`${card} space-y-2 text-sm text-slate-600`}>
        <p>Every event on the events team&apos;s Google calendar shows up here in Events, by itself, every 10 minutes:</p>
        <ul className="space-y-1.5">
          <li className="flex gap-2"><span aria-hidden>➕</span><span><b className="text-slate-800">New in Google</b> → added to Events (one per date), with hours and address. You fill in the cost.</span></li>
          <li className="flex gap-2"><span aria-hidden>✏️</span><span><b className="text-slate-800">Moved or changed in Google</b> → the date, hours or address change here too. Cost, team, contacts and notes stay.</span></li>
          <li className="flex gap-2"><span aria-hidden>✖️</span><span><b className="text-slate-800">Cancelled in Google</b> → removed here. If anyone is scheduled, clocked in or got leads there, it&apos;s marked Cancelled instead.</span></li>
          <li className="flex gap-2"><span aria-hidden>🔁</span><span>Events already in RyzeOS for that day (like the December list) are matched, not doubled.</span></li>
        </ul>
        <p className="text-xs text-slate-500">Read only: RyzeOS never changes the Google calendar. Past events are never touched. Delete an event here and it stays gone.</p>
      </section>

      {!gcalKeysSet() ? (
        <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-700" data-testid="egcal-no-keys">{user.role.key === "owner"
          ? <>Almost ready: the Google keys aren&apos;t in Netlify yet. Finish the Google Calendar setup in <a href="/settings/integrations#googlecalendar" className="font-medium text-violet-700 underline">Settings → Integrations</a>, then come back here.</>
          : "Coming soon. The Owner is finishing the Google setup."}</p>
      ) : !ready ? (
        <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-700">Google Calendar is switched off in Settings → Integrations.</p>
      ) : !connected ? (
        <section className={`${card} space-y-3`}>
          <p className="font-semibold text-slate-900">Connect the events calendar</p>
          <p className="text-sm text-slate-600">Sign in with a Google account that can see the events calendar ({DEFAULT_EVENTS_CALENDAR}): Arash&apos;s own, or yours if it&apos;s shared with you. Google asks to let RyzeOS <b>see</b> your calendars and events; tick every box.</p>
          <a href={url!} className="flex w-full items-center justify-center rounded-xl bg-violet-700 px-5 py-3.5 font-semibold text-white sm:inline-flex sm:w-auto" data-testid="egcal-connect">Connect Google calendar</a>
          <p className="text-xs text-slate-500">In the iPhone app this opens in Safari; switch back to the app when it says connected.</p>
        </section>
      ) : (
        <>
          <section className={`${card} space-y-2 text-sm`}>
            <p className="text-slate-700">Reading <b className="text-slate-900">{c.calendarName || c.calendarId}</b>{c.googleEmail ? <> as {c.googleEmail}</> : null}.</p>
            <p className="text-slate-600">{c.lastSyncAt ? `Last synced ${when(c.lastSyncAt)}` : "First sync starting"}. {linked} upcoming event{linked === 1 ? "" : "s"} follow Google.
              {c.last && !c.lastError ? ` Last run: ${c.last.added} new, ${c.last.linked} matched, ${c.last.updated} updated, ${c.last.removed + c.last.cancelled} removed, ${c.last.skipped} left out.` : ""}</p>
            {c.lastError && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900" data-testid="egcal-error">{c.lastError}</p>}
            {c.needsReconnect && url && <a href={url} className="flex w-full items-center justify-center rounded-xl bg-violet-700 px-5 py-3.5 font-semibold text-white sm:inline-flex sm:w-auto">Reconnect Google calendar</a>}
            {!c.needsReconnect && <form action={eventsGcalSyncNowAction}><button className="w-full rounded-xl bg-violet-700 px-5 py-3 font-semibold text-white sm:w-auto" data-testid="egcal-sync">Sync now</button></form>}
          </section>

          {!c.needsReconnect && <form action={eventsGcalOptionsAction} className={`${card} space-y-4`}>
            <p className="font-semibold text-slate-900">What comes in</p>
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Calendar</span>
              {cals?.length ? (
                <select name="calendarId" defaultValue={c.calendarId} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base">
                  {!cals.some((x) => x.id === c.calendarId) && <option value={c.calendarId}>{c.calendarName || c.calendarId}</option>}
                  {cals.map((x) => <option key={x.id} value={x.id}>{x.name}{x.name !== x.id ? ` (${x.id})` : ""}</option>)}
                </select>
              ) : <input name="calendarId" defaultValue={c.calendarId} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-3 text-base" />}
            </label>
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm"><input type="checkbox" name="needAddress" defaultChecked={c.needAddress} className="mt-0.5 h-5 w-5 shrink-0" />
              <span><b className="text-slate-800">Only events with an address</b><span className="block text-slate-500">Leaves out reminders and personal things with no location.</span></span></label>
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Leave out titles with these words</span>
              <textarea name="skipWords" defaultValue={c.skipWords} rows={3} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
              <span className="mt-1 block text-xs text-slate-500">Separate with commas. Meetings other people invite Arash to are always left out.</span>
            </label>
            {c.ignored.length > 0 && <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm"><input type="checkbox" name="clearHidden" className="mt-0.5 h-5 w-5 shrink-0" />
              <span><b className="text-slate-800">Bring back {c.ignored.length} deleted event{c.ignored.length === 1 ? "" : "s"}</b><span className="block text-slate-500">Events deleted in RyzeOS stay out until you tick this.</span></span></label>}
            <button className="w-full rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-800 sm:w-auto">Save</button>
          </form>}

          <details className="confirm-pop">
            <summary className="cursor-pointer text-sm font-medium text-red-700 hover:underline">Disconnect</summary>
            <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
              <p className="text-base font-semibold text-slate-900">Stop following the Google calendar?</p>
              <p className="text-slate-600">New and changed Google events stop coming in. Everything already in Events stays as it is.</p>
              <form action={eventsGcalDisconnectAction}><button className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white" data-testid="egcal-disconnect">Yes, disconnect</button></form>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
