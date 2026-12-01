import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { listReps } from "@/lib/reps";
import { regionOf } from "@/lib/geo";
import { addDays, azMidnight, colorForRep, dayMap, ymd } from "@/lib/day-map";
import { appointmentScope } from "@/lib/scope";
import { RepPicker } from "@/components/rep-picker";
import { ParamSelect } from "@/components/param-select";
import { AssignRep } from "@/components/assign-rep";
import { CalendarDnd } from "@/components/calendar-dnd";
import { can } from "@/lib/permissions";
import { redirect } from "next/navigation";
import { CalendarTabs } from "@/components/calendar-tabs";
import { TaskToolbar } from "@/components/task-toolbar";
import { TaskChip } from "@/components/task-chip";
import { tasksByDay } from "@/lib/tasks";
import { DayMapPanel } from "@/components/day-map-panel";
import { MonthPill } from "@/components/schedule/month-pill";
import { WeekStrip } from "@/components/schedule/week-strip";
import { FilterSheet } from "@/components/schedule/filter-sheet";
import { FitHeight } from "@/components/schedule/fit-height";

const TZ = "America/Phoenix";
const START_HOUR = 7, END_HOUR = 21, HOUR_PX = 56;
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" AM", "a").replace(" PM", "p");
const clock = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** Minutes after midnight in Arizona. */
const azMinutes = (d: Date) => { const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number); return (h % 24) * 60 + m; };
const weekday = (day: string) => azMidnight(day).getUTCDay(); // Arizona midnight is 07:00 UTC on the same date
const startOfWeek = (day: string) => addDays(day, -weekday(day)); // weeks start on Sunday
const label = (day: string, o: Intl.DateTimeFormatOptions) => azMidnight(day).toLocaleDateString("en-US", { timeZone: TZ, ...o });

const VIEWS = ["day", "list", "map", "week", "month"] as const;
type View = (typeof VIEWS)[number];
const TYPE_LABEL: Record<string, string> = { sales: "Sales appointment", measure: "Measure", install: "Install", service: "Service call" };
const STATUS_LABEL: Record<string, string> = { scheduled: "Scheduled", confirmed: "Confirmed", ran: "Ran", no_show: "No-show" };
/** Left bar on each card: what state the appointment is in. */
const STATUS_BAR: Record<string, string> = { scheduled: "bg-violet-600", confirmed: "bg-green-600", ran: "bg-slate-400", no_show: "bg-amber-500" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ day?: string; view?: string; rep?: string; reps?: string; show?: string; sales?: string; tasks?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const own = session.user.role.ownRecordsOnly;
  const sp = await searchParams;
  // Production people (no sales pipeline) land on the production side of the calendar.
  if (!sp.sales && !can(perms, "pipeline") && !can(perms, "leads") && can(perms, "production")) redirect("/production/calendar");
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const view: View = (VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as View) : "day";

  // Range loaded: the week around the picked day (the week strip shows dots for it), or the whole month grid.
  let from: string, count: number;
  if (view === "month") { const first = `${day.slice(0, 7)}-01`; from = startOfWeek(first); count = 42; }
  else { from = startOfWeek(day); count = 7; }
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));

  // Selected reps (?reps=id,id,none); none selected = everyone. ?rep= still works for old links.
  const picked = (sp.reps ?? (sp.rep === "mine" ? user.id : sp.rep) ?? "").split(",").filter(Boolean);
  const pickedIds = picked.filter((x) => x !== "none");
  const SHOW: Record<string, object> = {
    assigned: { assignedToId: { not: null } },
    unassigned: { assignedToId: null, status: { in: ["scheduled", "confirmed"] } },
    upcoming: { status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date() } },
    completed: { status: "ran" },
  };
  const show = sp.show && SHOW[sp.show] ? sp.show : "";
  const repWhere = picked.length ? { OR: [...(pickedIds.length ? [{ assignedToId: { in: pickedIds } }, { shadows: { some: { id: { in: pickedIds } } } }] : []), ...(picked.includes("none") ? [{ assignedToId: null }] : [])] } : {};
  const [appts, reps, taskMap, map] = await Promise.all([
    db.appointment.findMany({ where: { ...appointmentScope(session), status: { not: "cancelled" }, startAt: { gte: azMidnight(from), lt: azMidnight(addDays(from, count)) }, AND: [repWhere, show ? SHOW[show] : {}] },
      orderBy: { startAt: "asc" }, take: 1500,
      include: { assignedTo: { select: { id: true, name: true } }, shadows: { select: { id: true, name: true } },
        customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true } }, opportunity: { select: { property: { select: { street1: true, city: true } } } } } }),
    listReps(),
    tasksByDay(session, from, count, sp.tasks === "all"),
    view === "map" ? dayMap({ scope: appointmentScope(session), day, rep: picked.length === 1 ? picked[0] : undefined }) : Promise.resolve(null),
  ]);
  type Appt = (typeof appts)[number];
  const tasksOn = (d: string) => taskMap.get(d) ?? [];
  const chips = (d: string) => tasksOn(d).map((t) => <TaskChip key={t.id} t={t} me={user.id} linkCustomers={can(perms, "customers")} />);
  const byDay = new Map<string, Appt[]>();
  for (const a of appts) { const k = ymd(a.startAt); byDay.set(k, [...(byDay.get(k) ?? []), a]); }
  const color = (id: string | null) => colorForRep(reps, id);

  const q = (o: Record<string, string | undefined>) => `/schedule?${new URLSearchParams(Object.entries({ view: view === "day" ? undefined : view, day: day === today ? undefined : day, reps: picked.join(",") || undefined, show: show || undefined, sales: sp.sales || undefined, tasks: sp.tasks || undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const canMove = can(perms, "scheduling", "edit");
  const canAssign = canMove && !own;
  const apptHref = (a: { id: string; startAt: Date; customer: { id: string } }) =>
    can(perms, "customers") ? `/customers/${a.customer.id}?appt=${a.id}` : `/calendar?day=${ymd(a.startAt)}&days=1`;
  const movable = (a: { status: string; assignedToId: string | null }) => canMove && (a.status === "scheduled" || a.status === "confirmed")
    && (!own || a.assignedToId === user.id);
  const shadowNote = (a: { shadows: { name: string }[] }) => (a.shadows.length ? ` · +${a.shadows.map((x) => x.name.split(" ")[0]).join(", ")}` : "");
  const address = (a: Appt) => {
    const p = a.opportunity?.property;
    return p?.street1 || p?.city ? [p.street1, p.city].filter(Boolean).join(", ") : [a.customer.billingStreet1, a.customer.billingCity].filter(Boolean).join(", ");
  };
  const filtersOn = picked.length > 0 || !!show || sp.tasks === "all";

  /** One appointment card: colored bar, customer, what it is, time, address. */
  const Card = ({ a, col, withRep }: { a: Appt; col?: string; withRep?: boolean }) => {
    const riding = !!col && col !== "none" && a.assignedToId !== col; // in a rep's column, but they're only shadowing
    const drag = !riding && movable(a);
    const done = a.status === "ran" || a.status === "no_show";
    return (
      <div draggable={drag} data-appt={drag ? a.id : undefined} data-start={a.startAt.toISOString()} data-rep={a.assignedToId ?? "none"}
        className={`rounded-xl bg-white shadow-sm ${riding ? "border-2 border-dashed border-slate-300" : "border border-slate-200"} ${drag ? "cursor-grab active:cursor-grabbing" : ""}`}>
        <Link href={apptHref(a)} draggable={false} className="flex gap-3 p-3">
          <span className={`w-1.5 shrink-0 self-stretch rounded-full ${STATUS_BAR[a.status] ?? "bg-violet-600"}`} />
          <span className={`min-w-0 flex-1 space-y-1 ${done ? "opacity-70" : ""}`}>
            <span className={`block font-bold leading-snug text-slate-900 ${a.status === "no_show" ? "line-through" : ""}`}>{a.customer.displayName}</span>
            <span className="block text-sm leading-snug text-slate-600">{TYPE_LABEL[a.type] ?? a.type}{a.status !== "scheduled" ? ` · ${STATUS_LABEL[a.status] ?? a.status}` : ""}</span>
            <span className="block text-sm leading-snug text-slate-700">{clock(a.startAt)} – {clock(a.endAt)}</span>
            {address(a) && <span className="block text-sm leading-snug text-slate-600 line-clamp-2">{address(a)}{a.customer.billingCity ? ` · ${regionOf(a.customer.billingCity)}` : ""}</span>}
            {withRep && (
              <span className={`flex items-center gap-1.5 text-sm ${a.assignedTo ? "text-slate-700" : "font-medium text-amber-700"}`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(a.assignedToId) }} />{a.assignedTo?.name ?? "No rep yet"}{shadowNote(a)}
              </span>
            )}
            {!withRep && riding && <span className="block text-xs font-medium text-indigo-700">Shadowing {a.assignedTo?.name ?? "(no rep yet)"}</span>}
            {!withRep && !riding && a.shadows.length > 0 && <span className="block text-xs text-indigo-700">+ {a.shadows.map((x) => x.name.split(" ")[0]).join(", ")} shadowing</span>}
          </span>
        </Link>
        {canAssign && !a.assignedToId && (a.status === "scheduled" || a.status === "confirmed") && (
          <div className="border-t border-slate-100 px-3 py-2"><AssignRep key={`${a.id}-${a.assignedToId ?? ""}`} appointmentId={a.id} repId={a.assignedToId} reps={reps} /></div>
        )}
      </div>
    );
  };

  // ── Day board: one column per rep (Unassigned first), like the night-before assigning view.
  const dayList = byDay.get(day) ?? [];
  const meRow = reps.find((r) => r.id === user.id) ?? { id: user.id, name: user.name };
  const repRows = (own ? [meRow] : reps).filter((r) => own || !picked.length || picked.includes(r.id));
  const ownCount = (id: string) => dayList.filter((a) => a.assignedToId === id).length;
  const board = [
    ...(!own && (!picked.length || picked.includes("none")) ? [{ id: "none", name: "Unassigned", list: dayList.filter((a) => !a.assignedToId) }] : []),
    ...[...repRows].sort((a, b) => Number(ownCount(b.id) > 0) - Number(ownCount(a.id) > 0))
      .map((r) => ({ id: r.id, name: r.name, list: dayList.filter((a) => a.assignedToId === r.id || a.shadows.some((x) => x.id === r.id)) })),
  ].filter((c) => c.id !== "none" || c.list.length || picked.includes("none"));

  const segment = (v: View, text: string, wide = false) => (
    <Link key={v} href={q({ view: v === "day" ? undefined : v })} className={`${wide ? "hidden md:block" : ""} flex-1 rounded-lg px-4 py-2 text-center text-base md:flex-none md:px-6 ${view === v ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{text}</Link>
  );
  const strip = days.slice(0, 7).map((d) => ({ day: d, letter: label(d, { weekday: "narrow" }), n: Number(d.slice(8)), href: q({ day: d === today ? undefined : d }), count: (byDay.get(d) ?? []).length }));
  const book = can(perms, "leads", "create");
  const legend = (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-violet-600" />Scheduled</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-green-600" />Confirmed</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-slate-400" />Ran</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-amber-500" />No-show</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border-2 border-dashed border-slate-300" />Shadowing</span>
          </p>
  );

  return (
    <div className="space-y-4">
      <CalendarTabs active="sales" sales production={can(perms, "production")} />
      {/* Month pill + icon buttons */}
      <div className="flex items-center justify-between gap-3">
        <MonthPill day={day} today={today} base={q({ day: undefined })} />
        <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-1.5 py-1 shadow-sm">
          <Link href={q({ day: undefined })} aria-label="Today" title="Today" className="relative flex h-11 w-11 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><rect x="12.5" y="13" width="4" height="4" rx="0.5" fill="currentColor" stroke="none" /></svg>
          </Link>
          <FilterSheet active={filtersOn}>
            {!own && <RepPicker reps={reps.map((r) => ({ ...r, color: color(r.id) }))} selected={picked} />}
            <ParamSelect name="show" label="Show" value={show} options={[["", "All appointments"], ["assigned", "Assigned"], ["unassigned", "Not assigned"], ["upcoming", "Upcoming"], ["completed", "Completed"]]} />
            <TaskToolbar everyone={sp.tasks === "all"} toggleHref={(all) => q({ tasks: all ? "all" : undefined })} />
            <div className="border-t border-slate-100 pt-3">{legend}{view === "day" && canAssign && <p className="mt-1 text-xs text-slate-500">On iPad or computer, drag a card to another rep&apos;s column to reassign it.</p>}</div>
            {filtersOn && <Link href={q({ reps: undefined, show: undefined, tasks: undefined })} className="block text-sm text-violet-700 hover:underline">Clear filters</Link>}
            <Link href={`/calendar?day=${day}&days=1`} className="block border-t border-slate-100 pt-3 text-sm text-violet-700 hover:underline">Assign Sales Appointment (list with status buttons) →</Link>
          </FilterSheet>
        </div>
      </div>

      {/* Day / List / Map (Week and Month on bigger screens) */}
      <div className="flex rounded-xl bg-slate-100 p-1 md:inline-flex">
        {segment("day", "Day")}{segment("list", "List")}{segment("map", "Map")}{segment("week", "Week", true)}{segment("month", "Month", true)}
      </div>

      {view !== "month" && (
        <WeekStrip days={strip} selected={view === "week" ? "" : day} today={today} prevHref={q({ day: addDays(day, -7) })} nextHref={q({ day: addDays(day, 7) })} />
      )}

      {view === "day" && (
        <>
          {tasksOn(day).length > 0 && <div className="flex gap-2 overflow-x-auto pb-1">{tasksOn(day).map((t) => <div key={t.id} className="w-56 shrink-0"><TaskChip t={t} me={user.id} linkCustomers={can(perms, "customers")} /></div>)}</div>}
          <CalendarDnd>
            <div className="-mx-4 border-y border-slate-200 bg-slate-100 md:mx-0 md:rounded-xl md:border">
              <FitHeight className="flex snap-x snap-mandatory overflow-auto overscroll-x-contain md:snap-none">
                {board.map((c) => {
                  const mine = c.list.filter((a) => (c.id === "none" ? !a.assignedToId : a.assignedToId === c.id));
                  const done = mine.filter((a) => a.status === "ran" || a.status === "no_show").length;
                  return (
                    <section key={c.id} data-drop-day={canAssign ? day : undefined} data-drop-rep={canAssign ? c.id : undefined} data-keep-time=""
                      className={`flex flex-none snap-start flex-col border-r border-slate-200 last:border-r-0 ${board.length === 1 ? "w-full md:max-w-md" : "w-[44vw] min-w-[10.5rem] max-w-[17rem] sm:w-64 sm:max-w-none"}`}>
                      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-3">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.id === "none" ? "#f59e0b" : color(c.id) }} />
                        <span className={`min-w-0 flex-1 truncate font-semibold ${c.id === "none" ? "text-amber-800" : "text-slate-900"}`}>{c.name}</span>
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-sm font-medium text-slate-700">{c.id === "none" ? mine.length : `${done}/${mine.length}`}</span>
                      </header>
                      <div className="flex-1 space-y-3 p-2.5 pb-24">
                        {c.list.map((a) => <Card key={a.id} a={a} col={c.id} />)}
                        {!c.list.length && <p className="pt-6 text-center text-sm text-slate-400">Nothing booked</p>}
                      </div>
                    </section>
                  );
                })}
                {!board.length && <p className="m-auto text-slate-500">No reps match the filters.</p>}
              </FitHeight>
            </div>
          </CalendarDnd>
        </>
      )}

      {view === "list" && (
        <div className="space-y-5 pb-20">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            if (!list.length && d !== day) return null;
            return (
              <section key={d} className="space-y-2">
                <h2 className={`text-sm font-semibold uppercase tracking-wide ${d === day ? "text-violet-700" : "text-slate-500"}`}>
                  {label(d, { weekday: "long", month: "short", day: "numeric" })}{d === today ? " · Today" : ""}<span className="ml-2 font-normal normal-case text-slate-400">{list.length || ""}</span></h2>
                {tasksOn(d).length > 0 && <div className="space-y-1">{chips(d)}</div>}
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((a) => <Card key={a.id} a={a} withRep />)}</div>
                {!list.length && <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-sm text-slate-500">Nothing booked.</p>}
              </section>
            );
          })}
        </div>
      )}

      {view === "map" && map && (
        <div className="pb-20">
          <DayMapPanel data={map} mapHeight={420} />
          <p className="mt-2 text-xs text-slate-500">Pin colors are reps; grey means no rep yet.</p>
        </div>
      )}

      {(view === "week" || view === "month") && (
      <CalendarDnd>
      {view === "month" ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const list = byDay.get(d) ?? [];
              const inMonth = d.slice(0, 7) === day.slice(0, 7);
              return (
                <div key={d} data-drop-month-day={canMove ? d : undefined} className={`min-h-28 border-b border-r border-slate-100 p-1.5 ${inMonth ? "" : "bg-slate-50/70"}`}>
                  <Link href={q({ view: undefined, day: d })} className={`inline-flex w-6 h-6 items-center justify-center rounded-full text-xs ${d === today ? "bg-violet-700 text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-400"}`}>{Number(d.slice(8))}</Link>
                  {tasksOn(d).length > 0 && <div className="mt-1 space-y-0.5">{chips(d)}</div>}
                  <ul className="mt-1 space-y-0.5">
                    {list.slice(0, 4).map((a) => (
                      <li key={a.id} className="truncate text-xs">
                        <Link href={apptHref(a)} draggable={movable(a)} data-appt={movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} className={`hover:underline ${movable(a) ? "cursor-grab" : ""}`}><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: color(a.assignedToId) }} />{time(a.startAt)} {a.customer.displayName}</Link>
                      </li>
                    ))}
                    {list.length > 4 && <li><Link href={q({ view: undefined, day: d })} className="text-xs text-violet-700">+{list.length - 4} more</Link></li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <div style={{ minWidth: 7 * 130 }}>
            <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: `3.5rem repeat(7, minmax(0, 1fr))` }}>
              <div />
              {days.map((d) => (
                <Link key={d} href={q({ view: undefined, day: d })} className={`px-2 py-2 text-sm border-l border-slate-200 ${d === today ? "text-violet-700 font-semibold" : "text-slate-700"}`}>
                  {label(d, { weekday: "short" })} <span className="text-slate-500">{label(d, { month: "numeric", day: "numeric" })}</span><span className="ml-1 text-xs text-slate-400">{(byDay.get(d) ?? []).length || ""}</span></Link>
              ))}
            </div>
            {days.some((d) => tasksOn(d).length) && (
              <div className="grid border-b border-slate-200 bg-amber-50/30" style={{ gridTemplateColumns: `3.5rem repeat(7, minmax(0, 1fr))` }}>
                <div className="pr-1.5 pt-1.5 text-right text-[11px] text-slate-400">Tasks</div>
                {days.map((d) => <div key={d} className="space-y-0.5 border-l border-slate-200 p-1">{chips(d)}</div>)}
              </div>
            )}
            <div className="grid relative" style={{ gridTemplateColumns: `3.5rem repeat(7, minmax(0, 1fr))` }}>
              <div>{Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                <div key={i} style={{ height: HOUR_PX }} className="text-[11px] text-slate-400 text-right pr-1.5 -mt-1.5">{((START_HOUR + i + 11) % 12) + 1}{START_HOUR + i < 12 ? "am" : "pm"}</div>))}</div>
              {days.map((d) => {
                const list = byDay.get(d) ?? [];
                // Side-by-side lanes for overlapping appointments.
                const lanes: number[] = []; const lane = new Map<string, number>();
                for (const a of list) {
                  const s = azMinutes(a.startAt);
                  let l = lanes.findIndex((end) => end <= s);
                  if (l < 0) { l = lanes.length; lanes.push(0); }
                  lanes[l] = s + Math.max(30, (a.endAt.getTime() - a.startAt.getTime()) / 60_000);
                  lane.set(a.id, l);
                }
                const width = 100 / Math.max(1, lanes.length);
                const nowMin = d === today ? azMinutes(new Date()) : -1;
                return (
                  <div key={d} data-drop-day={canMove ? d : undefined} data-start-hour={START_HOUR} data-hour-px={HOUR_PX}
                    className={`relative border-l border-slate-200 ${d === today ? "bg-violet-50/30" : ""}`} style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}>
                    {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => <div key={i} className="border-t border-slate-100" style={{ height: HOUR_PX }} />)}
                    {nowMin >= START_HOUR * 60 && nowMin < END_HOUR * 60 && <div className="absolute inset-x-0 border-t-2 border-red-500 z-10" style={{ top: ((nowMin - START_HOUR * 60) / 60) * HOUR_PX }} />}
                    {list.map((a) => {
                      const s = Math.max(azMinutes(a.startAt), START_HOUR * 60);
                      const mins = Math.max(30, (a.endAt.getTime() - a.startAt.getTime()) / 60_000);
                      const faded = a.status === "no_show";
                      return (
                        <Link key={a.id} href={apptHref(a)} draggable={movable(a)} data-appt={movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} title={`${time(a.startAt)}–${time(a.endAt)} ${a.customer.displayName} · ${a.assignedTo?.name ?? "No rep yet"}${shadowNote(a)} · ${a.status}`}
                          className={`absolute rounded-md px-1.5 py-1 text-[11px] leading-tight overflow-hidden shadow-sm hover:z-20 hover:shadow-md text-white ${movable(a) ? "cursor-grab active:cursor-grabbing" : ""} ${faded ? "opacity-50 line-through" : ""} ${a.assignedToId ? "" : "ring-2 ring-amber-400"}`}
                          style={{ top: ((s - START_HOUR * 60) / 60) * HOUR_PX + 1, height: (mins / 60) * HOUR_PX - 2, left: `calc(${lane.get(a.id)! * width}% + 2px)`, width: `calc(${width}% - 4px)`, background: color(a.assignedToId) }}>
                          <p className="font-semibold truncate">{time(a.startAt)} {a.customer.displayName}</p>
                          <p className="truncate opacity-90">{a.assignedTo?.name ?? "No rep yet"}{shadowNote(a)}{a.status === "confirmed" ? " · ✓" : a.status === "ran" ? " · ran" : ""}</p>
                          {a.customer.billingCity && <p className="truncate opacity-80">{a.customer.billingCity} · {regionOf(a.customer.billingCity)}</p>}
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      </CalendarDnd>
      )}

      {show === "unassigned" && canAssign && appts.length > 0 && (view === "week" || view === "month") && (
        <div className="bg-white rounded-xl border border-amber-300 p-4 space-y-2">
          <p className="font-semibold text-slate-900">Assign reps <span className="font-normal text-slate-500">· {appts.length} without a rep</span></p>
          <ul className="divide-y divide-slate-100">
            {appts.map((a) => (
              <li key={a.id} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="w-40 font-mono text-slate-700">{label(ymd(a.startAt), { weekday: "short", month: "numeric", day: "numeric" })} {time(a.startAt)}</span>
                <Link href={`/customers/${a.customer.id}`} className="font-medium text-slate-900 hover:text-violet-700 min-w-40">{a.customer.displayName}</Link>
                <span className="text-slate-500 min-w-40">{a.customer.billingCity ? `${a.customer.billingCity} · ${regionOf(a.customer.billingCity)}` : "No address"}</span>
                <AssignRep key={`${a.id}-${a.assignedToId ?? ""}`} appointmentId={a.id} repId={a.assignedToId} reps={reps} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === "list" && legend}
      {(view === "week" || view === "month") && (
        <p className="text-xs text-slate-500">Colours are reps; an amber outline means no rep yet. ✓ = confirmed. Click an appointment to open the customer{canMove ? "; drag it to move it" : ""}.</p>
      )}

      {book && (
        <Link href="/leads?add=1" aria-label="Book an appointment" title="Book an appointment"
          className="fixed right-4 z-30 flex h-16 w-16 items-center justify-center rounded-full bg-violet-700 text-white shadow-xl hover:bg-violet-800 md:right-8"
          style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}>
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </Link>
      )}
    </div>
  );
}
