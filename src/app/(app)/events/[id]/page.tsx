import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, seesAllEvents } from "@/lib/permissions";
import { phone, usd } from "@/lib/format";
import { placesReady } from "@/lib/places";
import { Directions } from "@/components/directions";
import { shortDate } from "@/components/simple-list";
import { EventForm } from "@/components/events/event-form";
import { SpotButton } from "@/components/events/spot-button";
import { ClockPinsMap, type ClockPin } from "@/components/events/clock-pins-map";
import { EVENT_STATUS, OUT_REASON, addDay, eventConfig, eventDays, eventStats, eventTeam, hasFence, hhmmLabel, hoursLabel, hoursOf, timeLabel, todayAz, type EventStatus } from "@/lib/events";
import { laterInSeries } from "@/lib/event-series";
import { deleteContactAction, deleteEventAction, saveContactAction, saveShiftsAction, setCreditAction, setEventStatusAction, relocateEventAction } from "../actions";

const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";
const btn = "rounded-xl border border-slate-200 bg-white py-2.5 text-center text-sm font-medium text-violet-700 active:bg-slate-100";

function ContactForm({ eventId, c }: { eventId: string; c?: { id: string; name: string; role: string | null; phone: string | null; email: string | null; notes: string | null } }) {
  return (
    <form action={saveContactAction} className="mt-2 grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="eventId" value={eventId} />{c && <input type="hidden" name="id" value={c.id} />}
      <input name="name" required defaultValue={c?.name} placeholder="Name" className={input} />
      <input name="role" defaultValue={c?.role ?? ""} placeholder="Role (organizer, venue…)" className={input} />
      <input name="phone" defaultValue={c?.phone ?? ""} placeholder="Phone" inputMode="tel" className={input} />
      <input name="email" defaultValue={c?.email ?? ""} placeholder="Email" type="email" className={input} />
      <input name="notes" defaultValue={c?.notes ?? ""} placeholder="Notes (best time to call…)" className={`${input} sm:col-span-2`} />
      <button className="justify-self-start rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save contact</button>
    </form>
  );
}

const PIN_FROM: Record<string, string> = { google: "found by Google Maps", census: "from the street address", census_checked: "from the street address",
  device: "set at the venue", approx: "city centre only" };

export default async function EventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; edit?: string }> }) {
  const { perms, user } = await requireAccess("events");
  const { id } = await params;
  const sp = await searchParams;
  const ev = await db.event.findUnique({ where: { id }, include: { contacts: { orderBy: { order: "asc" } }, shifts: { include: { user: { select: { id: true, name: true, phone: true } } } } } });
  if (!ev) notFound();
  // Without "Events: every event", only events they're scheduled for or clocked in at (David, 2026-12-02).
  if (!seesAllEvents(perms) && !ev.shifts.some((x) => x.userId === user.id) && !(await db.timeEntry.findFirst({ where: { eventId: id, userId: user.id }, select: { id: true } }))) redirect(`/events?error=${encodeURIComponent("You can only open the events you're scheduled to work.")}`);
  const edit = can(perms, "events", "edit"), pay = can(perms, "events", "approve");
  const directory = can(perms, "events_directory"), editContacts = edit && can(perms, "events_directory", "edit");
  const [cfg, series] = await Promise.all([eventConfig(), ev.seriesId && seesAllEvents(perms) ? db.event.findMany({ where: { seriesId: ev.seriesId }, orderBy: { startDay: "asc" }, select: { id: true, startDay: true, endDay: true, status: true } }) : []]);
  const later = edit && ev.seriesId ? (await laterInSeries(ev)).length : 0;
  if (sp.edit && edit) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Link href={`/events/${ev.id}`} className="text-sm text-violet-700 hover:underline">‹ {ev.name}</Link>
        <h1 className="text-2xl font-bold text-slate-900">Edit event</h1>
        {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
        <EventForm event={ev} lookup={placesReady()} radiusFeet={cfg.radiusFeet} today={todayAz()} later={later} />
      </div>
    );
  }
  const [team, entries, stats] = await Promise.all([
    edit ? eventTeam({ activeOnly: true }) : [],
    edit ? db.timeEntry.findMany({ where: { eventId: id }, orderBy: { clockInAt: "desc" }, include: { user: { select: { id: true, name: true } } } }) : [],
    edit ? eventStats([id]) : null,
  ]);
  const s = stats?.by.get(id);
  // A lead on the wrong event (e.g. picked next week's market by mistake) can be moved to the one it came from.
  const moveTo = edit && stats?.deals.length ? [ev, ...(await db.event.findMany({ where: { id: { not: ev.id }, status: { not: "cancelled" }, startDay: { lte: todayAz(), gte: addDay(ev.startDay, -45) } },
    orderBy: [{ startDay: "desc" }], take: 80, select: { id: true, name: true, startDay: true, endDay: true } }))] : [ev];
  const st = EVENT_STATUS[ev.status as EventStatus] ?? EVENT_STATUS.planned;
  const addr = [ev.street, ev.city, ev.state, ev.zip].filter(Boolean).join(", ");
  const working = new Set(ev.shifts.map((x) => x.userId));
  // Every clock-in / clock-out spot on one map with the event's address pin (David 2026-12-12).
  const pins: ClockPin[] = !edit ? [] : [
    ...(ev.latitude != null && ev.longitude != null ? [{ lat: ev.latitude, lng: ev.longitude, kind: "event" as const, title: ev.venue || ev.name }] : []),
    ...entries.flatMap((e) => [
      ...(e.inLat != null && e.inLng != null ? [{ lat: e.inLat, lng: e.inLng, kind: "in" as const, title: `${e.user.name} clocked in ${shortDate(e.clockInAt)} ${timeLabel(e.clockInAt)}` }] : []),
      ...(e.outLat != null && e.outLng != null && e.clockOutAt ? [{ lat: e.outLat, lng: e.outLng, kind: "out" as const, title: `${e.user.name} clocked out ${timeLabel(e.clockOutAt)}` }] : []),
    ]),
  ];
  const onNow = new Set(entries.filter((e) => !e.clockOutAt).map((e) => e.userId));
  const hours = entries.reduce((a, e) => a + hoursOf(e), 0);
  const wages = entries.reduce((a, e) => a + hoursOf(e) * Number(e.hourlyRate), 0);
  const cost = ev.cost != null ? Number(ev.cost) : null;
  const dot = { blue: "bg-sky-500", green: "bg-green-600", gray: "bg-slate-400", red: "bg-red-600" }[st.dot];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/events" className="text-sm text-violet-700 hover:underline">‹ Events</Link>
        <span className="ml-auto flex items-center gap-1.5 text-sm text-slate-600"><span className={`h-2.5 w-2.5 rounded-sm ${dot}`} />{st.label}</span>
        {can(perms, "events", "create") && <Link href={`/events/new?from=${ev.id}`} className="rounded-full bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Schedule again</Link>}
      </div>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{ev.name}</h1>
        <p className="text-slate-700">{eventDays(ev)} · {hhmmLabel(ev.opensAt)}–{hhmmLabel(ev.closesAt)}</p>
        {(ev.venue || addr) && <p className="text-sm text-slate-600">{ev.venue}{ev.venue && addr ? " · " : ""}{addr && <Directions address={addr} className="text-left hover:underline">{addr}</Directions>}</p>}
        {ev.googleEventId && <p className="mt-1 text-xs text-slate-500" data-testid="from-google">📅 From the events Google calendar. Date, hours and address follow it{edit ? <> (<Link href="/events/google" className="text-violet-700 hover:underline">settings</Link>)</> : null}.</p>}
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <div className="grid grid-cols-3 gap-2">
        {addr ? <Directions address={addr} className={btn}>Directions</Directions> : <span className={`${btn} text-slate-300`}>Directions</span>}
        {can(perms, "leads", "create") ? <Link href={`/leads/event?eventId=${ev.id}`} className={btn}>Sign up</Link> : <span className={`${btn} text-slate-300`}>Sign up</span>}
        {edit ? <Link href={`/events/${ev.id}?edit=1`} className={btn}>Edit</Link> : <Link href="/events/calendar" className={btn}>Calendar</Link>}
      </div>

      {edit && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          {Object.entries(EVENT_STATUS).map(([k, v]) => (
            <form key={k} action={setEventStatusAction}><input type="hidden" name="id" value={ev.id} /><input type="hidden" name="status" value={k} />
              <button className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${ev.status === k ? "bg-slate-800 text-white" : "bg-slate-200/80 text-slate-700"}`}>{v.label}</button></form>))}
        </div>
      )}

      {s && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900">Results</h2>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
            {[["Leads", String(s.leads)], ["Ran", String(s.ran)], ["Sold", String(s.sold)], ["Sold total", usd(s.revenue)],
              ["Cost per lead", cost != null && s.leads ? usd((cost + (pay ? wages : 0)) / s.leads) : "—"]].map(([l, v]) => (
              <div key={l} className="rounded-lg bg-slate-50 px-2 py-2"><p className="text-lg font-bold tabular-nums text-slate-900">{v}</p><p className="text-xs text-slate-500">{l}</p></div>))}
          </div>
          {cost != null && <p className="mt-2 text-xs text-slate-500">Booth cost {usd(cost)}{pay ? ` + wages ${usd(wages)} (${hoursLabel(hours)})` : ""}. Bonuses and mileage aren&apos;t in cost per lead.</p>}
        </section>
      )}

      {directory && <section className={card}>
        <h2 className="font-semibold text-slate-900">Contacts</h2>
        {!ev.contacts.length && <p className="mt-1 text-sm text-slate-500">No contacts yet.</p>}
        <ul className="mt-1 divide-y divide-slate-100">{ev.contacts.map((c) => (
          <li key={c.id} className="py-3">
            <p className="font-medium text-slate-900">{c.name}{c.role && <span className="font-normal text-slate-500"> · {c.role}</span>}</p>
            <p className="flex flex-wrap gap-x-4 text-sm">
              {c.phone && <a href={`tel:${c.phone}`} className="text-violet-700">{phone(c.phone)}</a>}
              {c.phone && <a href={`sms:${c.phone}`} className="text-violet-700">Text</a>}
              {c.email && <a href={`mailto:${c.email}`} className="text-violet-700">{c.email}</a>}</p>
            {c.notes && <p className="text-sm text-slate-600">{c.notes}</p>}
            {editContacts && (
              <details className="mt-1 text-sm"><summary className="cursor-pointer text-slate-500">Edit</summary>
                <ContactForm eventId={ev.id} c={c} />
                <form action={deleteContactAction} className="mt-2"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-700">Remove contact</button></form>
              </details>)}
          </li>))}</ul>
        {editContacts && <details className="mt-1"><summary className="cursor-pointer text-sm font-medium text-violet-700">+ Add a contact</summary><ContactForm eventId={ev.id} /></details>}
      </section>}

      {series.length > 1 && (
        <section className={card} data-testid="event-series">
          <h2 className="font-semibold text-slate-900">Repeats <span className="font-normal text-slate-400">date {series.findIndex((x) => x.id === ev.id) + 1} of {series.length}</span></h2>
          <div className="mt-2 flex flex-wrap gap-2">{series.map((x) => (
            <Link key={x.id} href={`/events/${x.id}`} aria-current={x.id === ev.id ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-sm ${x.id === ev.id ? "bg-slate-800 text-white" : "bg-slate-200/80 text-slate-700"} ${x.status === "cancelled" ? "line-through" : ""}`}>{eventDays(x)}</Link>))}</div>
        </section>
      )}

      {ev.notes && <section className={card}><h2 className="font-semibold text-slate-900">Notes for the team</h2><p className="mt-1 whitespace-pre-wrap text-slate-800">{ev.notes}</p></section>}

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Clock-in and auto clock-out</h2>
        <p className="mt-1 text-sm text-slate-700">Brand ambassadors can clock in from anywhere; their phone&apos;s spot is saved as a pin at clock-in and clock-out (see the map under Hours at this event). Anyone still clocked in {cfg.graceMinutes} minutes after closing is clocked out then ({hhmmLabel(ev.closesAt)} close).</p>
        {ev.latitude != null && ev.longitude != null ? (
          <p className="mt-1 text-sm text-slate-600">Event address pin: <a href={`https://www.google.com/maps/search/?api=1&query=${ev.latitude},${ev.longitude}`} target="_blank" rel="noreferrer" className="font-medium text-violet-700 hover:underline">see it on the map</a>
            {" "}<span className="text-slate-500">({PIN_FROM[ev.locationSource ?? ""] ?? "from the address"}). Used to show how far each clock-in was from the event.</span></p>)
          : <p className="mt-1 text-sm text-slate-500">The map couldn&apos;t find this address yet, so clock-in pins can&apos;t show how far they were from the event.</p>}
        {edit && <div className="mt-2 flex flex-wrap gap-2">
          {ev.locationSource !== "device" && placesReady() && (ev.street || ev.venue) && (
            <form action={relocateEventAction}><input type="hidden" name="id" value={ev.id} />
              <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-violet-700">🔎 Look up the address again</button></form>)}
          <SpotButton eventId={ev.id} label={hasFence(ev) ? "Move the event pin to where I am" : "Set the event pin to where I am"} />
        </div>}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Working this event <span className="font-normal text-slate-400">{ev.shifts.length}</span></h2>
        {!edit && (ev.shifts.length ? <ul className="mt-1 text-sm text-slate-700">{ev.shifts.map((x) => <li key={x.id}>{x.user.name}</li>)}</ul> : <p className="mt-1 text-sm text-slate-500">Nobody scheduled yet.</p>)}
        {edit && (
          <form action={saveShiftsAction} className="mt-2 space-y-2">
            <input type="hidden" name="eventId" value={ev.id} />
            {!team.length && <p className="text-sm text-slate-500">No brand ambassadors yet. Add them on the <Link href="/events/team" className="text-violet-700 hover:underline">Team</Link> page.</p>}
            <div className="grid gap-1 sm:grid-cols-2">{team.map((t) => (
              <label key={t.userId} className="flex items-center gap-3 rounded-lg px-2 py-2 active:bg-slate-50">
                <input type="checkbox" name="userId" value={t.userId} defaultChecked={working.has(t.userId)} className="h-5 w-5 accent-violet-700" />
                <span className="text-slate-900">{t.user.name}</span>{onNow.has(t.userId) && <span className="text-xs font-medium text-green-700">on the clock</span>}
              </label>))}</div>
            {team.length > 0 && <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save who&apos;s working</button>}
          </form>
        )}
      </section>

      {edit && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900">Hours at this event <span className="font-normal text-slate-400">{hoursLabel(hours)}</span></h2>
          {pins.length > 0 && <div className="mt-2"><ClockPinsMap pins={pins} /></div>}
          {!entries.length ? <p className="mt-1 text-sm text-slate-500">Nobody has clocked in yet.</p> : (
            <ul className="mt-1 divide-y divide-slate-100 text-sm">{entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2">
                <Link href={`/events/team/${e.user.id}`} className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{e.user.name}</span>
                  <span className="block truncate text-slate-500">{shortDate(e.clockInAt)} · {timeLabel(e.clockInAt)}–{e.clockOutAt ? timeLabel(e.clockOutAt) : "now"}{e.outReason ? ` · ${OUT_REASON[e.outReason] ?? ""}` : ""}</span>
                  {e.flag && <span className="block text-xs text-amber-700">⚠︎ {e.flag}</span>}
                </Link>
                <span className="font-semibold tabular-nums text-slate-900">{hoursLabel(hoursOf(e))}</span>
              </li>))}</ul>
          )}
        </section>
      )}

      {stats && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900">Leads from this event <span className="font-normal text-slate-400">{stats.deals.length}</span></h2>
          <p className="text-xs text-slate-500">The bonus goes to the brand ambassador who booked the lead. If two teamed up, add the second one and they split it 50/50. Change it here if it&apos;s wrong.</p>
          {!stats.deals.length && <p className="mt-1 text-sm text-slate-500">No leads yet. Leads signed up with <Link href={`/leads/event?eventId=${ev.id}`} className="text-violet-700 hover:underline">event sign-up</Link> show here.</p>}
          <ul className="mt-1 divide-y divide-slate-100">{stats.deals.map((d) => (
            <li key={d.id} className="py-3">
              <div className="flex items-baseline gap-2">
                <Link href={`/customers/${d.customerId}`} className="min-w-0 flex-1 truncate font-medium text-slate-900 hover:text-violet-700">{d.customer.displayName}</Link>
                <span className="shrink-0 text-sm text-slate-600">{d.soldAt ? `Sold ${usd(d.soldTotal)}` : d.ranAt ? "Ran" : d.stage.name}</span>
              </div>
              <form action={setCreditAction} className="mt-1 flex flex-wrap items-center gap-2">
                <input type="hidden" name="opportunityId" value={d.id} /><input type="hidden" name="back" value={`/events/${ev.id}`} />
                {(() => {
                  const opts = [...team.map((t) => ({ id: t.userId, name: t.user.name })), ...[d.eventWorker, d.eventWorker2].filter((w): w is { id: string; name: string } => !!w && !team.some((t) => t.userId === w.id))];
                  return <>
                    <select name="workerId" defaultValue={d.eventWorkerId ?? ""} aria-label="Brand ambassador" className="min-w-0 flex-1 basis-36 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm">
                      <option value="">No credit</option>
                      {opts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <select name="workerId2" defaultValue={d.eventWorker2Id ?? ""} aria-label="Second brand ambassador" className="min-w-0 flex-1 basis-36 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm">
                      <option value="">+ Teammate (split)</option>
                      {opts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </>;
                })()}
                <select name="eventId" defaultValue={ev.id} aria-label="Event" className="min-w-0 flex-1 basis-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  {moveTo.map((o) => <option key={o.id} value={o.id}>{o.id === ev.id ? `This event (${eventDays(o)})` : `Move to: ${o.name} · ${eventDays(o)}`}</option>)}
                </select>
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Save</button>
              </form>
            </li>))}</ul>
        </section>
      )}

      {can(perms, "events", "delete") && (
        <form action={deleteEventAction} className="text-right"><input type="hidden" name="id" value={ev.id} />
          <button className="text-sm text-red-700 hover:underline">{series.length > 1 ? "Delete just this date" : "Delete this event"}</button></form>
      )}
      {can(perms, "events", "delete") && later > 0 && (
        <details className="text-right text-sm"><summary className="cursor-pointer list-none text-red-700 hover:underline">Delete this and all later dates</summary>
          <form action={deleteEventAction} className="mt-2 rounded-xl border border-red-200 bg-red-50 p-4 text-left">
            <input type="hidden" name="id" value={ev.id} /><input type="hidden" name="scope" value="following" />
            <p className="text-red-900">This deletes {eventDays(ev)} and the {later} date{later === 1 ? "" : "s"} after it. Anyone scheduled is told. Earlier dates stay.</p>
            <button className="mt-3 w-full rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white">Yes, delete {later + 1} dates</button>
          </form></details>
      )}
    </div>
  );
}
