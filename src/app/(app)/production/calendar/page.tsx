import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fieldCrewWhere } from "@/lib/crews";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { jobScope } from "@/lib/scope";
import { addDays, azMidnight, colorForRep, ymd } from "@/lib/day-map";
import { visitDays } from "@/lib/visits";
import { ParamSelect } from "@/components/param-select";
import { VisitDnd } from "@/components/visit-dnd";
import { CalendarTabs } from "@/components/calendar-tabs";
import { TaskToolbar } from "@/components/task-toolbar";
import { TaskChip } from "@/components/task-chip";
import { tasksByDay } from "@/lib/tasks";
import { FitHeight } from "@/components/schedule/fit-height";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" AM", "a").replace(" PM", "p");
const label = (day: string, o: Intl.DateTimeFormatOptions) => azMidnight(day).toLocaleDateString("en-US", { timeZone: TZ, ...o });
const startOfWeek = (day: string) => addDays(day, -azMidnight(day).getUTCDay()); // Sunday, like the sales calendar
type View = "day" | "week" | "month";

/** Production calendar: job visits by day, by crew in Day view. Drag a visit to another day to move it. */
export default async function ProductionCalendar({ searchParams }: { searchParams: Promise<{ day?: string; view?: string; crew?: string; show?: string; tasks?: string }> }) {
  const session = await requireAccess("production");
  const { perms } = session;
  const sp = await searchParams;
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  let from: string, count: number;
  if (view === "day") { from = day; count = 1; }
  else if (view === "week") { from = startOfWeek(day); count = 7; }
  else { from = startOfWeek(`${day.slice(0, 7)}-01`); count = 42; }
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));
  const rangeStart = azMidnight(from), rangeEnd = azMidnight(addDays(from, count));
  const crewId = sp.crew ?? "", show = sp.show === "open" || sp.show === "done" ? sp.show : "";

  const where: Prisma.VisitWhereInput = {
    startAt: { lt: rangeEnd }, OR: [{ endAt: { gt: rangeStart } }, { endAt: null, startAt: { gte: rangeStart } }],
    job: { customer: { isTest: false }, AND: [jobScope(session)], stage: { isLost: false } },
    ...(crewId === "none" ? { assignments: { none: { crewMember: fieldCrewWhere } } } : crewId ? { assignments: { some: { crewMemberId: crewId } } } : {}),
    ...(show === "open" ? { completedAt: null } : show === "done" ? { completedAt: { not: null } } : {}),
  };
  const [visits, crews, taskMap] = await Promise.all([
    db.visit.findMany({ where, orderBy: { startAt: "asc" }, take: 1500, include: {
      assignments: { include: { crewMember: { select: { id: true, name: true } } } },
      job: { select: { id: true, number: true, title: true, customer: { select: { displayName: true } }, property: { select: { city: true } }, stage: { select: { name: true, color: true } } } } } }),
    db.crewMember.findMany({ where: fieldCrewWhere, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    tasksByDay(session, from, count, sp.tasks === "all"),
  ]);
  const tasksOn = (d: string) => taskMap.get(d) ?? [];
  const chips = (d: string) => tasksOn(d).map((t) => <TaskChip key={t.id} t={t} me={session.user.id} linkCustomers={can(perms, "customers")} />);
  const byDay = new Map<string, typeof visits>();
  for (const v of visits) for (const d of visitDays(v.startAt!, v.endAt)) byDay.set(d, [...(byDay.get(d) ?? []), v]);
  const color = (id: string | null | undefined) => colorForRep(crews, id);
  const crewIds = new Set(crews.map((c) => c.id));
  const fieldCrew = (v: (typeof visits)[number]) => v.assignments.filter((a) => crewIds.has(a.crewMember.id));
  const canMove = can(perms, "production", "edit");

  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const prev = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01` : addDays(day, -step);
  const next = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, 32).slice(0, 7)}-01` : addDays(day, step);
  const q = (o: Record<string, string | undefined>) => `/production/calendar?${new URLSearchParams(Object.entries({ day, view, crew: crewId || undefined, show: show || undefined, tasks: sp.tasks || undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  const title = view === "month" ? label(day, { month: "long", year: "numeric" })
    : view === "week" ? `${label(days[0], { month: "short", day: "numeric" })} – ${label(days[6], { month: "short", day: "numeric", year: "numeric" })}`
    : label(day, { weekday: "long", month: "long", day: "numeric" });

  const Card = ({ v, d, compact, col }: { v: (typeof visits)[number]; d: string; compact?: boolean; col?: string }) => {
    const all = visitDays(v.startAt!, v.endAt), n = all.indexOf(d) + 1;
    const movable = canMove && !v.completedAt;
    const crewNames = v.assignments.map((a) => a.crewMember.name).join(", ");
    const c = color(fieldCrew(v)[0]?.crewMember.id);
    return (
      <Link href={`/jobs/${v.job!.id}#visits`} draggable={movable} data-visit={movable ? v.id : undefined} data-from-day={d} data-first-day={all[0]} data-from-crew={col}
        title={`${v.job!.customer.displayName} · Job #${v.job!.number}${crewNames ? ` · ${crewNames}` : ""}${all.length > 1 ? ` · day ${n} of ${all.length}` : ""}`}
        className={`block rounded-md px-1.5 py-1 text-[11px] leading-tight text-white shadow-sm hover:shadow-md ${movable ? "cursor-grab active:cursor-grabbing" : ""} ${v.completedAt ? "opacity-50" : ""} ${fieldCrew(v).length ? "" : "ring-2 ring-amber-400"}`}
        style={{ background: c }}>
        <p className="truncate font-semibold">{n === 1 && !v.allDay ? `${time(v.startAt!)} ` : ""}{v.job!.customer.displayName}{v.completedAt ? " ✓" : ""}</p>
        {!compact && <>
          <p className="truncate opacity-90">#{v.job!.number}{v.job!.property?.city ? ` · ${v.job!.property.city}` : ""}{all.length > 1 ? ` · day ${n}/${all.length}` : ""}</p>
          <p className="truncate opacity-90">{crewNames || "No crew"}</p>
        </>}
      </Link>);
  };

  // Day view: a column per crew member (and "No crew"), filtered by the crew picker.
  const dayList = byDay.get(day) ?? [];
  const crewCols = [{ id: "none", name: "No field crew" }, ...crews]
    .filter((c) => !crewId || crewId === c.id)
    .map((c) => ({ ...c, list: dayList.filter((v) => c.id === "none" ? !v.assignments.some((a) => crewIds.has(a.crewMember.id)) : v.assignments.some((a) => a.crewMember.id === c.id)) }))
    .filter((c) => c.list.length || crewId === c.id || (c.id !== "none" && !crewId && view === "day" && crews.length <= 8));

  return (
    <div className="space-y-4">
      <CalendarTabs active="production" sales={can(perms, "scheduling")} production />
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Production calendar <span className="text-slate-500 font-normal text-lg">{title}</span></h1>
        <div className="flex flex-wrap gap-2 text-sm items-center">
          <Link href={q({ day: prev })} className="rounded-md border border-slate-300 bg-white px-3 py-1" aria-label="Previous">←</Link>
          <Link href={q({ day: today })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Today</Link>
          <Link href={q({ day: next })} className="rounded-md border border-slate-300 bg-white px-3 py-1" aria-label="Next">→</Link>
          <span className="w-2" />
          {(["day", "week", "month"] as View[]).map((v) => <Link key={v} href={q({ view: v })} className={chip(view === v)}>{v[0].toUpperCase() + v.slice(1)}</Link>)}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <ParamSelect name="crew" label="Crew" value={crewId} options={[["", "All crews"], ["none", "No field crew yet"], ...crews.map((c) => [c.id, c.name] as [string, string])]} />
        <ParamSelect name="show" label="Show" value={show} options={[["", "All visits"], ["open", "Not done"], ["done", "Done"]]} />
        <span className="ml-auto text-sm text-slate-500">{visits.length} visit{visits.length === 1 ? "" : "s"} in view</span>
      </div>
      <TaskToolbar everyone={sp.tasks === "all"} toggleHref={(all) => q({ tasks: all ? "all" : undefined })} />

      <VisitDnd>
        {view === "day" ? (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {tasksOn(day).length > 0 && <div className="flex flex-wrap items-start gap-1 border-b border-slate-200 bg-amber-50/30 p-1.5"><span className="pt-0.5 pr-1 text-[11px] text-slate-400">Tasks</span>{tasksOn(day).map((t) => <div key={t.id} className="w-56"><TaskChip t={t} me={session.user.id} linkCustomers={can(perms, "customers")} /></div>)}</div>}
            {/* Each crew column scrolls up and down on its own; the board only swipes sideways. */}
            <FitHeight min={240} className="overflow-x-auto overflow-y-hidden overscroll-x-contain">
            <div className="grid h-full min-w-full grid-rows-1" style={{ gridTemplateColumns: `repeat(${Math.max(crewCols.length, 1)}, minmax(170px, 1fr))` }}>
              {crewCols.map((c) => (
                <div key={c.id} data-crew-name={c.name} className="flex h-full min-h-0 flex-col border-l border-slate-200 first:border-l-0">
                  <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-2 py-2 text-sm text-slate-700 truncate">
                    <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: color(c.id === "none" ? null : c.id) }} />{c.name} <span className="text-xs text-slate-400">{c.list.length || ""}</span></div>
                  <div data-drop-day={canMove ? day : undefined} data-drop-crew={canMove ? c.id : undefined} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-y-contain p-1.5 pb-28 [-webkit-overflow-scrolling:touch]">{c.list.map((v) => <Card key={v.id} v={v} d={day} col={c.id} />)}</div>
                </div>))}
              {!crewCols.length && <p className="p-8 text-center text-slate-500" data-drop-day={canMove ? day : undefined}>Nothing booked this day.</p>}
            </div>
            </FitHeight>
          </div>
        ) : view === "week" ? (
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <div className="grid grid-cols-7" style={{ minWidth: 900 }}>
              {days.map((d) => (
                <div key={d} className="border-l border-slate-200 first:border-l-0">
                  <Link href={q({ view: "day", day: d })} className={`block border-b border-slate-200 bg-slate-50 px-2 py-2 text-sm ${d === today ? "font-semibold text-violet-700" : "text-slate-700"}`}>
                    {label(d, { weekday: "short" })} <span className="text-slate-500">{label(d, { month: "numeric", day: "numeric" })}</span> <span className="text-xs text-slate-400">{(byDay.get(d) ?? []).length || ""}</span></Link>
                  <div data-drop-day={canMove ? d : undefined} className={`min-h-96 space-y-1.5 p-1.5 ${d === today ? "bg-violet-50/30" : ""}`}>
                    {chips(d)}{(byDay.get(d) ?? []).map((v) => <Card key={v.id} v={v} d={d} />)}</div>
                </div>))}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d) => {
                const list = byDay.get(d) ?? [];
                const inMonth = d.slice(0, 7) === day.slice(0, 7);
                return (
                  <div key={d} data-drop-day={canMove ? d : undefined} className={`min-h-28 border-b border-r border-slate-100 p-1.5 ${inMonth ? "" : "bg-slate-50/70"}`}>
                    <Link href={q({ view: "day", day: d })} className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${d === today ? "bg-violet-700 text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-400"}`}>{Number(d.slice(8))}</Link>
                    <div className="mt-1 space-y-0.5">
                      {chips(d)}
                      {list.slice(0, 4).map((v) => <Card key={v.id} v={v} d={d} compact />)}
                      {list.length > 4 && <Link href={q({ view: "day", day: d })} className="text-xs text-violet-700">+{list.length - 4} more</Link>}
                    </div>
                  </div>);
              })}
            </div>
          </div>
        )}
      </VisitDnd>
      <p className="text-xs text-slate-500">Colours are crews (the first crew on the visit); an amber outline means no crew yet; faded with ✓ means done. Click a visit to open the job and tap <b>Assign crew</b> or <b>Change crew</b>{canMove ? "; drag it to another day to move it (multi-day visits move together); in Day view, drag it into a crew’s column to give it to that crew" : ""}. Book visits from a job page with <b>Schedule a visit</b>.</p>
    </div>
  );
}
