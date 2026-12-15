import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { addDays, azMidnight, ymd } from "@/lib/day-map";
import { visitDays } from "@/lib/visits";
import { WeekStrip } from "@/components/schedule/week-strip";
import { CrewTabs } from "@/components/crew-tabs";
import { isInvoicingCrew } from "@/lib/sub-invoices";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" AM", "a").replace(" PM", "p");
const label = (day: string, o: Intl.DateTimeFormatOptions) => azMidnight(day).toLocaleDateString("en-US", { timeZone: TZ, ...o });
const startOfWeek = (day: string) => addDays(day, -azMidnight(day).getUTCDay()); // Sunday, like the other calendars
type View = "day" | "week" | "month";

/**
 * Field Crew calendar: only visits assigned to the signed-in crew, by day / week / month. Tapping a visit opens its
 * card on My jobs (address + work order). Only names, addresses and job titles are loaded: nothing with money.
 */
export default async function CrewCalendar({ searchParams }: { searchParams: Promise<{ day?: string; view?: string }> }) {
  const session = await requireAccess("projects");
  const sp = await searchParams;
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const view: View = sp.view === "week" || sp.view === "month" ? sp.view : "day";
  let from: string, count: number;
  if (view === "day") { from = startOfWeek(day); count = 7; } // the week strip shows dots for the whole week
  else if (view === "week") { from = startOfWeek(day); count = 7; }
  else { from = startOfWeek(`${day.slice(0, 7)}-01`); count = 42; }
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));
  const rangeStart = azMidnight(from), rangeEnd = azMidnight(addDays(from, count));

  const crew = await db.crewMember.findUnique({ where: { userId: session.user.id }, select: { id: true, kind: true, rateSheetId: true } });
  const visits = crew ? await db.visit.findMany({
    where: { assignments: { some: { crewMemberId: crew.id } }, startAt: { lt: rangeEnd }, OR: [{ endAt: { gt: rangeStart } }, { endAt: null, startAt: { gte: rangeStart } }] },
    orderBy: { startAt: "asc" }, take: 500,
    select: { id: true, title: true, allDay: true, startAt: true, endAt: true, completedAt: true,
      job: { select: { number: true, title: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true } } } } },
  }) : [];
  const unscheduled = crew ? await db.visit.count({ where: { assignments: { some: { crewMemberId: crew.id } }, startAt: null, completedAt: null } }) : 0;
  const byDay = new Map<string, typeof visits>();
  for (const v of visits) for (const d of visitDays(v.startAt!, v.endAt)) byDay.set(d, [...(byDay.get(d) ?? []), v]);
  const on = (d: string) => byDay.get(d) ?? [];

  const q = (o: { day?: string; view?: View }) => `/crew/calendar?${new URLSearchParams({ view: o.view ?? view, day: o.day ?? day })}`;
  const open = (id: string) => `/crew?${new URLSearchParams({ visit: id, back: q({}) })}`;
  const step = view === "month" ? 0 : 7;
  const prev = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01` : addDays(day, -step);
  const next = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, 32).slice(0, 7)}-01` : addDays(day, step);
  const title = view === "month" ? label(day, { month: "long", year: "numeric" })
    : view === "week" ? `${label(days[0], { month: "short", day: "numeric" })} – ${label(days[6], { month: "short", day: "numeric" })}`
    : label(day, { weekday: "long", month: "long", day: "numeric" });
  const chip = (sel: boolean) => `flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium ${sel ? "bg-slate-900 text-white" : "text-slate-700"}`;
  const btn = "flex h-9 min-w-9 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-sm";

  const whenText = (v: (typeof visits)[number], d: string) => {
    const all = visitDays(v.startAt!, v.endAt), n = all.indexOf(d) + 1;
    const t = v.allDay ? "All day" : n === 1 ? `${time(v.startAt!)}${v.endAt && all.length === 1 ? ` – ${time(v.endAt)}` : ""}` : "All day";
    return all.length > 1 ? `${t} · day ${n} of ${all.length}` : t;
  };
  /** Big tappable card (Day view, phone week list, month's picked day). */
  const Card = ({ v, d }: { v: (typeof visits)[number]; d: string }) => (
    <li>
      <Link href={open(v.id)} className={`flex gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm active:bg-slate-50 ${v.completedAt ? "opacity-60" : ""}`}>
        <span className={`w-1.5 shrink-0 rounded-full ${v.completedAt ? "bg-slate-400" : "bg-violet-600"}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">{whenText(v, d)}{v.completedAt ? " · Done ✓" : ""}</span>
          <span className="block truncate text-base text-slate-800">{v.job?.customer.displayName ?? v.title}</span>
          {v.job?.property && <span className="block truncate text-sm text-slate-500">📍 {[v.job.property.street1, v.job.property.city].filter(Boolean).join(", ")}</span>}
          <span className="block truncate text-sm text-slate-600">{v.job ? `Job #${v.job.number} · ${v.job.title}` : v.title}</span>
        </span>
        <span className="self-center text-xl text-slate-300">›</span>
      </Link>
    </li>
  );
  /** Small coloured chip for the week grid and month cells (iPad/computer). */
  const Mini = ({ v, d }: { v: (typeof visits)[number]; d: string }) => {
    const all = visitDays(v.startAt!, v.endAt), n = all.indexOf(d) + 1;
    return (
      <Link href={open(v.id)} className={`block rounded-md px-1.5 py-1 text-[11px] leading-tight text-white shadow-sm ${v.completedAt ? "bg-slate-400" : "bg-violet-600"}`}>
        <span className="block truncate font-semibold">{n === 1 && !v.allDay ? `${time(v.startAt!)} ` : ""}{v.job?.customer.displayName ?? v.title}{v.completedAt ? " ✓" : ""}</span>
        <span className="block truncate opacity-90">{v.job?.property?.city ?? ""}{all.length > 1 ? ` · day ${n}/${all.length}` : ""}</span>
      </Link>
    );
  };
  const empty = (text: string) => <li className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-sm text-slate-500">{text}</li>;

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-28">
      <CrewTabs active="calendar" invoices={!!crew && isInvoicingCrew(crew)} />
      {!crew ? <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">Your login isn&apos;t linked to a crew name yet. Ask the office to link it in Settings, then Users.</p> : <>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full rounded-lg bg-slate-100 p-1 sm:w-64">
            {(["day", "week", "month"] as View[]).map((v) => <Link key={v} href={q({ view: v })} className={chip(view === v)}>{v[0].toUpperCase() + v.slice(1)}</Link>)}
          </div>
          <div className="flex flex-1 items-center gap-2 sm:justify-end">
            <Link href={q({ day: prev })} className={btn} aria-label="Previous">‹</Link>
            <Link href={q({ day: today })} className={btn}>Today</Link>
            <Link href={q({ day: next })} className={btn} aria-label="Next">›</Link>
            <span className="ml-1 truncate text-base font-semibold text-slate-900">{title}</span>
          </div>
        </div>
        {unscheduled > 0 && <Link href="/crew" className="block rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">{unscheduled} visit{unscheduled === 1 ? " has" : "s have"} no date yet. See them on the List.</Link>}

        {view === "day" ? (
          <>
            <WeekStrip days={days.map((d) => ({ day: d, letter: label(d, { weekday: "narrow" }), n: Number(d.slice(8)), href: q({ day: d }), count: on(d).length }))}
              selected={day} today={today} prevHref={q({ day: addDays(day, -7) })} nextHref={q({ day: addDays(day, 7) })} />
            <ul className="space-y-2">{on(day).map((v) => <Card key={v.id} v={v} d={day} />)}{!on(day).length && empty("No jobs this day.")}</ul>
          </>
        ) : view === "week" ? (
          <>
            {/* Phone: the week as a list of days. iPad/computer: seven columns. */}
            <div className="space-y-4 md:hidden">
              {days.map((d) => (
                <section key={d}>
                  <Link href={q({ view: "day", day: d })} className={`mb-1.5 block text-sm font-semibold ${d === today ? "text-violet-700" : "text-slate-700"}`}>{label(d, { weekday: "long", month: "short", day: "numeric" })}{d === today ? " · Today" : ""}</Link>
                  <ul className="space-y-2">{on(d).map((v) => <Card key={v.id} v={v} d={d} />)}{!on(d).length && <li className="text-sm text-slate-400">Nothing booked</li>}</ul>
                </section>))}
            </div>
            <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:grid md:grid-cols-7">
              {days.map((d) => (
                <div key={d} className="border-l border-slate-200 first:border-l-0">
                  <Link href={q({ view: "day", day: d })} className={`block border-b border-slate-200 bg-slate-50 px-2 py-2 text-sm ${d === today ? "font-semibold text-violet-700" : "text-slate-700"}`}>
                    {label(d, { weekday: "short" })} <span className="text-slate-500">{label(d, { month: "numeric", day: "numeric" })}</span></Link>
                  <div className={`min-h-80 space-y-1.5 p-1.5 ${d === today ? "bg-violet-50/30" : ""}`}>{on(d).map((v) => <Mini key={v.id} v={v} d={d} />)}</div>
                </div>))}
            </div>
          </>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500 md:text-left">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="px-2 py-1.5">{d}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {days.map((d) => {
                  const list = on(d), inMonth = d.slice(0, 7) === day.slice(0, 7), sel = d === day;
                  return (
                    <div key={d} className={`min-h-14 border-b border-r border-slate-100 p-1 md:min-h-28 md:p-1.5 ${inMonth ? "" : "bg-slate-50/70"} ${sel ? "bg-violet-50" : ""}`}>
                      {/* Tapping the day (anywhere on phone) picks it; its jobs are listed under the month. */}
                      <Link href={q({ day: d })} className="flex h-full flex-col items-center md:inline-flex md:h-auto" aria-label={label(d, { weekday: "long", month: "long", day: "numeric" })}>
                        <span className={`mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm md:mt-0 md:h-6 md:w-6 md:text-xs ${d === today ? "bg-violet-700 text-white" : sel ? "ring-2 ring-violet-600 text-violet-800" : inMonth ? "text-slate-700" : "text-slate-400"}`}>{Number(d.slice(8))}</span>
                        <span className="mt-1 flex h-1.5 gap-0.5 md:hidden">
                          {list.slice(0, 3).map((v) => <span key={v.id} className={`h-1.5 w-1.5 rounded-full ${v.completedAt ? "bg-slate-400" : "bg-violet-600"}`} />)}
                        </span>
                      </Link>
                      <div className="mt-1 hidden space-y-0.5 md:block">
                        {list.slice(0, 3).map((v) => <Mini key={v.id} v={v} d={d} />)}
                        {list.length > 3 && <Link href={q({ view: "day", day: d })} className="text-xs text-violet-700">+{list.length - 3} more</Link>}
                      </div>
                    </div>);
                })}
              </div>
            </div>
            <section>
              <h2 className="mb-1.5 text-sm font-semibold text-slate-700">{label(day, { weekday: "long", month: "long", day: "numeric" })}</h2>
              <ul className="space-y-2">{on(day).map((v) => <Card key={v.id} v={v} d={day} />)}{!on(day).length && empty("No jobs this day.")}</ul>
            </section>
          </>
        )}
      </>}
    </div>
  );
}
