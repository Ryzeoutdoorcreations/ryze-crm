import Link from "next/link";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, seesAllEvents } from "@/lib/permissions";
import { ListSearch } from "@/components/list-search";
import { RowList, type ListRow } from "@/components/simple-list";
import { ClockCard } from "@/components/events/clock-card";
import { EventsTabs } from "@/components/events/events-tabs";
import { EVENT_STATUS, clockCardFor, closeOverdueClocks, eventDays, eventStats, hhmmLabel, hoursLabel, hoursOf, timeLabel, todayAz, type EventStatus } from "@/lib/events";
import { eventsGcal, isConnected } from "@/lib/events-google";
import { managerClockOutAction } from "./actions";

/** Managers: events this week where clock-in is locked because the map spot isn't known (David, 2026-12-08). */
async function NoSpotWarning() {
  const day = todayAz(), week = new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const evs = await db.event.findMany({ where: { status: { not: "cancelled" }, endDay: { gte: day }, startDay: { lte: week },
    OR: [{ latitude: null }, { longitude: null }, { locationSource: "approx" }] }, orderBy: { startDay: "asc" }, take: 6, select: { id: true, name: true, startDay: true, endDay: true } });
  if (!evs.length) return null;
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" data-testid="no-spot">
      <p className="font-medium">⚠︎ Clock-in is locked at {evs.length === 6 ? "6+" : evs.length} event{evs.length === 1 ? "" : "s"} this week: the map can&apos;t find the booth.</p>
      <ul className="mt-1 space-y-0.5">{evs.map((e) => <li key={e.id}><Link href={`/events/${e.id}`} className="underline">{e.name}</Link> · {eventDays(e)}</li>)}</ul>
      <p className="mt-1 text-xs">Open one to fix the address, or tap Use my location here at the booth.</p>
    </section>
  );
}

/** Managers: is the events Google calendar feeding this list? */
async function GoogleLine() {
  const c = await eventsGcal();
  const on = isConnected(c), bad = on && (c.needsReconnect || !!c.lastError);
  const ago = on && c.lastSyncAt ? Math.max(0, Math.round((Date.now() - new Date(c.lastSyncAt).getTime()) / 60_000)) : null;
  return (
    <Link href="/events/google" data-testid="egcal-line" className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${bad ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"}`}>
      <span aria-hidden>📅</span>
      <span className="min-w-0 flex-1 truncate">{!on ? "Pull events from the Google calendar automatically" : bad ? "Google calendar needs attention" : `Following the Google calendar${ago != null ? ` · synced ${ago < 1 ? "just now" : ago < 60 ? `${ago} min ago` : `${Math.round(ago / 60)} h ago`}` : ""}`}</span>
      <span className="font-medium text-violet-700">{on ? "Settings" : "Set up"} ›</span>
    </Link>
  );
}

const PAGE = 60;
const CHIPS = [["today", "Today"], ["upcoming", "Upcoming"], ["past", "Past"], ["cancelled", "Cancelled"], ["all", "All"]] as const;

/** Events home: clock in, who's on the clock, and the list of events. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; ok?: string; error?: string }> }) {
  const session = await requireAccess("events");
  const { perms, user } = session;
  after(() => closeOverdueClocks().catch(() => 0));
  const sp = await searchParams;
  const show = CHIPS.some(([k]) => k === sp.show) ? sp.show! : "upcoming";
  const term = (sp.q ?? "").trim();
  const day = todayAz();
  const manage = can(perms, "events", "edit");
  const filter: Record<string, Prisma.EventWhereInput> = {
    today: { startDay: { lte: day }, endDay: { gte: day }, status: { not: "cancelled" } },
    upcoming: { endDay: { gte: day }, status: { not: "cancelled" } },
    past: { endDay: { lt: day }, status: { not: "cancelled" } },
    cancelled: { status: "cancelled" }, all: {},
  };
  // Without "Events: every event" people see only the events they're scheduled to work (David, 2026-12-02).
  const all = seesAllEvents(perms), directory = can(perms, "events_directory");
  const scope: Prisma.EventWhereInput = all ? {} : { shifts: { some: { userId: user.id } } };
  const where: Prisma.EventWhereInput = { AND: [filter[show], scope, ...(term ? [{ OR: [{ name: { contains: term, mode: "insensitive" as const } }, { venue: { contains: term, mode: "insensitive" as const } },
    { city: { contains: term, mode: "insensitive" as const } }, ...(directory ? [{ contacts: { some: { name: { contains: term, mode: "insensitive" as const } } } }] : [])] }] : [])] };
  const [events, counts, clock, onClock] = await Promise.all([
    db.event.findMany({ where, orderBy: show === "past" || show === "all" || show === "cancelled" ? [{ startDay: "desc" }] : [{ startDay: "asc" }, { opensAt: "asc" }], take: PAGE,
      include: { _count: { select: { shifts: true } } } }),
    Promise.all(["today", "upcoming"].map((k) => db.event.count({ where: { AND: [filter[k], scope] } }))),
    clockCardFor(user.id),
    manage ? db.timeEntry.findMany({ where: { clockOutAt: null }, orderBy: { clockInAt: "asc" }, include: { user: { select: { id: true, name: true } }, event: { select: { id: true, name: true } } } }) : [],
  ]);
  const stats = manage ? (await eventStats(events.map((e) => e.id))).by : null;
  const rows: ListRow[] = events.map((e) => {
    const s = stats?.get(e.id);
    const st = EVENT_STATUS[e.status as EventStatus] ?? EVENT_STATUS.planned;
    const live = e.status !== "cancelled" && e.startDay <= day && e.endDay >= day;
    return {
      id: e.id, href: `/events/${e.id}`, name: e.name, icon: "event",
      sub: [eventDays(e), `${hhmmLabel(e.opensAt)}–${hhmmLabel(e.closesAt)}`, e.venue || e.city, e._count.shifts ? `${e._count.shifts} working` : null],
      status: live ? { label: "Today", dot: "violet" } : { label: st.label, dot: st.dot },
      right: s && (s.leads || e.endDay < day) ? `${s.leads} lead${s.leads === 1 ? "" : "s"}${s.sold ? ` · ${s.sold} sold` : ""}` : null,
    };
  });
  const chipHref = (k: string) => `/events?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(k === "upcoming" ? {} : { show: k }) })}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Events</h1>
        {can(perms, "leads", "create") && <Link href="/leads/event" data-tour="event-signup" className="text-sm font-medium text-violet-700 hover:underline">Sign up a customer ›</Link>}
      </div>
      <EventsTabs perms={perms} on="events" onTeam={!!clock} />
      {manage && <GoogleLine />}
      {manage && <NoSpotWarning />}
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {clock && <ClockCard {...clock} />}

      {manage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">On the clock now <span className="font-normal text-slate-400">{onClock.length}</span></h2>
          {!onClock.length ? <p className="mt-1 text-sm text-slate-500">Nobody is clocked in.</p> : (
            <ul className="mt-2 divide-y divide-slate-100">{onClock.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-green-600" />
                <Link href={`/events/team/${t.user.id}`} className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{t.user.name}</span>
                  <span className="block truncate text-sm text-slate-500">{t.event?.name ?? "No event"} · since {timeLabel(t.clockInAt)}{t.flag ? " · ⚠︎ check" : ""}</span>
                </Link>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{hoursLabel(hoursOf(t))}</span>
                <form action={managerClockOutAction}><input type="hidden" name="id" value={t.id} />
                  <button className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 active:bg-slate-100">Clock out</button></form>
              </li>))}</ul>
          )}
        </section>
      )}

      {can(perms, "events", "create") && (
        <Link href="/events/new" className="flex items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white active:bg-violet-800">+ New event</Link>
      )}
      <ListSearch value={term} placeholder={directory ? "Search event, venue, city or contact" : "Search event, venue or city"} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        {CHIPS.map(([k, label], i) => (
          <Link key={k} href={chipHref(k)} scroll={false}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${show === k ? "bg-slate-800 text-white" : "bg-slate-200/80 text-slate-700 hover:bg-slate-300"}`}>
            {label}{i < 2 && <span className={show === k ? "text-white/70" : "text-slate-500"}>{counts[i]}</span>}</Link>
        ))}
      </div>
      <section>
        <h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">{term ? `Results (${events.length})` : CHIPS.find(([k]) => k === show)![1]}{!all && " · events you're working"}</h2>
        <RowList rows={rows} icon="event" empty={term ? "No events match that search." : show === "today" ? "No events today." : show === "upcoming" ? (all ? "No upcoming events yet." : "You aren\u2019t scheduled for any upcoming events yet.") : "Nothing here."} />
      </section>
    </div>
  );
}
