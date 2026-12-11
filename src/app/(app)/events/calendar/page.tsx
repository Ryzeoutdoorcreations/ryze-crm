import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, seesAllEvents } from "@/lib/permissions";
import { EventsTabs } from "@/components/events/events-tabs";
import { addDay, azAt, eventDays, hhmmLabel, hhmmShort, todayAz, TZ, HOME_OMIT } from "@/lib/events";

const COLORS: Record<string, string> = { planned: "bg-sky-100 text-sky-900 border-sky-300", confirmed: "bg-green-100 text-green-900 border-green-300",
  done: "bg-slate-100 text-slate-600 border-slate-300", cancelled: "bg-red-50 text-red-700 border-red-200 line-through" };
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The events calendar, separate from the sales appointment calendar: a month grid on iPad and computer, a day-by-day list on a phone. */
export default async function EventsCalendarPage({ searchParams }: { searchParams: Promise<{ month?: string; mine?: string }> }) {
  const { perms, user } = await requireAccess("events");
  const sp = await searchParams;
  const today = todayAz();
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const nextMonth = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`;
  const prevMonth = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}`;
  const last = addDay(`${nextMonth}-01`, -1);
  const all = seesAllEvents(perms);
  const mine = sp.mine === "1" || !all; // without "Events: every event", only the events they're working
  const [events, onTeam] = await Promise.all([
    db.event.findMany({ where: { startDay: { lte: last }, endDay: { gte: first }, ...(mine ? { shifts: { some: { userId: user.id } } } : {}) },
      orderBy: [{ startDay: "asc" }, { opensAt: "asc" }], include: { shifts: { select: { userId: true, user: { select: { name: true } } } } } }),
    db.eventStaff.findUnique({ where: { userId: user.id }, omit: HOME_OMIT }),
  ]);
  const gridStart = addDay(first, -((azAt(first, "12:00").getUTCDay() + 6) % 7));
  const days: string[] = [];
  for (let d = gridStart; days.length < 42 && (days.length % 7 !== 0 || d <= last); d = addDay(d, 1)) days.push(d);
  const on = (d: string) => events.filter((e) => e.startDay <= d && e.endDay >= d);
  const title = azAt(first, "12:00").toLocaleDateString("en-US", { timeZone: TZ, month: "long", year: "numeric" });
  const q = (o: Record<string, string>) => `/events/calendar?${new URLSearchParams({ month, ...(mine ? { mine: "1" } : {}), ...o })}`;
  const monthDays = days.filter((d) => d.startsWith(month) && on(d).length);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">{all ? "Events calendar" : "My events calendar"}</h1>
      <EventsTabs perms={perms} on="calendar" onTeam={!!onTeam?.active} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={q({ month: prevMonth })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Previous month">‹</Link>
        <h2 className="min-w-40 text-center text-lg font-semibold text-slate-900">{title}</h2>
        <Link href={q({ month: nextMonth })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Next month">›</Link>
        {month !== today.slice(0, 7) && <Link href={q({ month: today.slice(0, 7) })} className="rounded-lg px-3 py-2 text-sm text-violet-700">Today</Link>}
        <div className="ml-auto flex gap-2">
          {onTeam && all && <Link href={mine ? q({ mine: "" }) : q({ mine: "1" })} className={`rounded-full px-4 py-2 text-sm font-medium ${mine ? "bg-slate-800 text-white" : "bg-slate-200/80 text-slate-700"}`}>My events</Link>}
          {can(perms, "events", "create") && <Link href="/events/new" className="rounded-full bg-violet-700 px-4 py-2 text-sm font-medium text-white">+ Event</Link>}
        </div>
      </div>

      {/* Phone: a list of the days that have events */}
      <div className="space-y-3 md:hidden">
        {!monthDays.length && <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">No events this month.</p>}
        {monthDays.map((d) => (
          <section key={d}>
            <h3 className={`mb-1 px-1 text-sm font-semibold ${d === today ? "text-violet-700" : "text-slate-500"}`}>{d === today ? "Today · " : ""}{azAt(d, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" })}</h3>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{on(d).map((e) => (
              <li key={e.id}><Link href={`/events/${e.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-100">
                <span className={`h-10 w-1.5 shrink-0 rounded-full border ${COLORS[e.status] ?? COLORS.planned}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold text-slate-900 ${e.status === "cancelled" ? "line-through" : ""}`}>{e.name}</span>
                  <span className="block truncate text-sm text-slate-500">{hhmmLabel(e.opensAt)}–{hhmmLabel(e.closesAt)}{e.venue || e.city ? ` · ${e.venue || e.city}` : ""}{e.startDay !== e.endDay ? ` · ${eventDays(e)}` : ""}</span>
                  {e.shifts.length > 0 && <span className="block truncate text-xs text-slate-500">👥 {e.shifts.map((s) => s.user.name.split(" ")[0]).join(", ")}</span>}
                </span>
              </Link></li>))}</ul>
          </section>))}
      </div>

      {/* iPad and computer: a month grid */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          {DOW.map((d) => <div key={d} className="py-2">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {days.map((d) => (
            <div key={d} className={`min-h-28 border-b border-r border-slate-100 p-1.5 ${d.startsWith(month) ? "" : "bg-slate-50/70"}`}>
              <p className={`mb-1 text-right text-xs ${d === today ? "font-bold text-violet-700" : d.startsWith(month) ? "text-slate-500" : "text-slate-300"}`}>
                {d === today ? <span className="rounded-full bg-violet-700 px-1.5 py-0.5 text-white">{Number(d.slice(8))}</span> : Number(d.slice(8))}</p>
              <div className="space-y-1">{on(d).map((e) => (
                <Link key={e.id} href={`/events/${e.id}`} title={`${e.name} · ${hhmmLabel(e.opensAt)}–${hhmmLabel(e.closesAt)}`}
                  className={`block rounded border px-1.5 py-0.5 text-xs font-medium ${COLORS[e.status] ?? COLORS.planned}`}>
                  <span className="block truncate">{e.startDay === d || d === gridStart || DOW[(azAt(d, "12:00").getUTCDay() + 6) % 7] === "Mon" ? e.name : `↳ ${e.name}`}</span>
                  <span className="block truncate text-[11px] font-normal tabular-nums opacity-75">{hhmmShort(e.opensAt)}–{hhmmShort(e.closesAt)}</span></Link>))}</div>
            </div>))}
        </div>
      </div>
      <p className="flex flex-wrap gap-3 text-xs text-slate-500">
        {Object.entries({ planned: "Planned", confirmed: "Confirmed", done: "Done", cancelled: "Cancelled" }).map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className={`h-3 w-3 rounded border ${COLORS[k]}`} />{l}</span>)}
        <span>This is the events calendar. Sales appointments stay on the main Calendar.</span>
      </p>
    </div>
  );
}
