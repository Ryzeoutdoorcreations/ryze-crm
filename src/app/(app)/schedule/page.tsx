import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { listReps } from "@/lib/reps";
import { regionOf } from "@/lib/geo";
import { addDays, azMidnight, colorForRep, ymd } from "@/lib/day-map";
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

const TZ = "America/Phoenix";
const START_HOUR = 7, END_HOUR = 21, HOUR_PX = 56;
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" AM", "a").replace(" PM", "p");
/** Minutes after midnight in Arizona. */
const azMinutes = (d: Date) => { const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number); return (h % 24) * 60 + m; };
const weekday = (day: string) => azMidnight(day).getUTCDay(); // Arizona midnight is 07:00 UTC on the same date
const startOfWeek = (day: string) => addDays(day, -weekday(day)); // weeks start on Sunday
const label = (day: string, o: Intl.DateTimeFormatOptions) => azMidnight(day).toLocaleDateString("en-US", { timeZone: TZ, ...o });

type View = "day" | "week" | "month";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ day?: string; view?: string; rep?: string; reps?: string; show?: string; sales?: string; tasks?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const sp = await searchParams;
  // Production people (no sales pipeline) land on the production side of the calendar.
  if (!sp.sales && !can(perms, "pipeline") && !can(perms, "leads") && can(perms, "production")) redirect("/production/calendar");
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";

  // Range shown
  let from: string, count: number;
  if (view === "day") { from = day; count = 1; }
  else if (view === "week") { from = startOfWeek(day); count = 7; }
  else { const first = `${day.slice(0, 7)}-01`; from = startOfWeek(first); count = 42; }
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
  const [appts, reps, taskMap] = await Promise.all([
    db.appointment.findMany({ where: { ...appointmentScope(session), status: { not: "cancelled" }, startAt: { gte: azMidnight(from), lt: azMidnight(addDays(from, count)) }, AND: [repWhere, show ? SHOW[show] : {}] },
      orderBy: { startAt: "asc" }, take: 1500,
      include: { assignedTo: { select: { id: true, name: true } }, shadows: { select: { id: true, name: true } }, customer: { select: { id: true, displayName: true, billingCity: true } } } }),
    listReps(),
    tasksByDay(session, from, count, sp.tasks === "all"),
  ]);
  const tasksOn = (d: string) => taskMap.get(d) ?? [];
  const chips = (d: string) => tasksOn(d).map((t) => <TaskChip key={t.id} t={t} me={user.id} linkCustomers={can(perms, "customers")} />);
  const anyTasks = days.some((d) => tasksOn(d).length);
  const byDay = new Map<string, typeof appts>();
  for (const a of appts) { const k = ymd(a.startAt); byDay.set(k, [...(byDay.get(k) ?? []), a]); }
  const color = (id: string | null) => colorForRep(reps, id);

  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const prev = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01` : addDays(day, -step);
  const next = view === "month" ? `${addDays(`${day.slice(0, 7)}-01`, 32).slice(0, 7)}-01` : addDays(day, step);
  const q = (o: Record<string, string | undefined>) => `/schedule?${new URLSearchParams(Object.entries({ day, view, reps: picked.join(",") || undefined, show: show || undefined, sales: sp.sales || undefined, tasks: sp.tasks || undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  const title = view === "month" ? label(day, { month: "long", year: "numeric" })
    : view === "week" ? `${label(days[0], { month: "short", day: "numeric" })} – ${label(days[6], { month: "short", day: "numeric", year: "numeric" })}`
    : label(day, { weekday: "long", month: "long", day: "numeric" });
  // Day view: one column per rep (plus "No rep yet"), so reps can be assigned the night before at a glance.
  type Col = { key: string; head: React.ReactNode; href?: string; list: typeof appts; today: boolean };
  const dayList = byDay.get(day) ?? [];
  const cols: Col[] = view === "day"
    ? [{ id: null as string | null, name: "No rep yet" }, ...reps].filter((r) => !picked.length || picked.includes(r.id ?? "none"))
        .map((r) => ({ key: r.id ?? "none", today: day === today, list: dayList.filter((a) => (a.assignedToId ?? null) === r.id || (!!r.id && a.shadows.some((x) => x.id === r.id))),
          head: <><span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: color(r.id) }} />{r.name}</> }))
        .filter((c, i) => i > 0 || c.list.length || picked.includes("none"))
    : days.map((d) => ({ key: d, today: d === today, list: byDay.get(d) ?? [], href: q({ view: "day", day: d }),
        head: <>{label(d, { weekday: "short" })} <span className="text-slate-500">{label(d, { month: "numeric", day: "numeric" })}</span><span className="ml-1 text-xs text-slate-400">{(byDay.get(d) ?? []).length || ""}</span></> }));
  const canMove = can(perms, "scheduling", "edit");
  const apptHref = (a: { id: string; startAt: Date; customer: { id: string } }) =>
    can(perms, "customers") ? `/customers/${a.customer.id}?appt=${a.id}` : `/calendar?day=${ymd(a.startAt)}&days=1`;
  const movable = (a: { status: string; assignedToId: string | null }) => canMove && (a.status === "scheduled" || a.status === "confirmed")
    && (!session.user.role.ownRecordsOnly || a.assignedToId === user.id);
  const shadowNote = (a: { shadows: { name: string }[] }) => (a.shadows.length ? ` · +${a.shadows.map((x) => x.name.split(" ")[0]).join(", ")}` : "");
  const unassigned = appts.filter((a) => !a.assignedToId && a.status !== "ran" && a.status !== "no_show").length;

  return (
    <div className="space-y-4">
      <CalendarTabs active="sales" sales production={can(perms, "production")} />
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Calendar <span className="text-slate-500 font-normal text-lg">{title}</span></h1>
        <div className="flex flex-wrap gap-2 text-sm items-center">
          <Link href={q({ day: prev })} className="rounded-md border border-slate-300 bg-white px-3 py-1" aria-label="Previous">←</Link>
          <Link href={q({ day: today })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Today</Link>
          <Link href={q({ day: next })} className="rounded-md border border-slate-300 bg-white px-3 py-1" aria-label="Next">→</Link>
          <span className="w-2" />
          {(["day", "week", "month"] as View[]).map((v) => <Link key={v} href={q({ view: v })} className={chip(view === v)}>{v[0].toUpperCase() + v.slice(1)}</Link>)}
          <Link href={`/calendar?day=${day}&days=1`} className="text-violet-700 hover:underline ml-2">List & map</Link>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        {!session.user.role.ownRecordsOnly && <RepPicker reps={reps.map((r) => ({ ...r, color: color(r.id) }))} selected={picked} />}
        <ParamSelect name="show" label="Show" value={show} options={[["", "All appointments"], ["assigned", "Assigned"], ["unassigned", "Not assigned"], ["upcoming", "Upcoming"], ["completed", "Completed"]]} />
        {unassigned > 0 && show !== "unassigned" && <Link href={q({ show: "unassigned" })} className="ml-auto text-sm text-amber-800 hover:underline">{unassigned} without a rep in this view: assign them →</Link>}
      </div>
      <TaskToolbar everyone={sp.tasks === "all"} toggleHref={(all) => q({ tasks: all ? "all" : undefined })} />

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
                  <Link href={q({ view: "day", day: d })} className={`inline-flex w-6 h-6 items-center justify-center rounded-full text-xs ${d === today ? "bg-violet-700 text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-400"}`}>{Number(d.slice(8))}</Link>
                  {tasksOn(d).length > 0 && <div className="mt-1 space-y-0.5">{chips(d)}</div>}
                  <ul className="mt-1 space-y-0.5">
                    {list.slice(0, 4).map((a) => (
                      <li key={a.id} className="truncate text-xs">
                        <Link href={apptHref(a)} draggable={movable(a)} data-appt={movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} className={`hover:underline ${movable(a) ? "cursor-grab" : ""}`}><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: color(a.assignedToId) }} />{time(a.startAt)} {a.customer.displayName}</Link>
                      </li>
                    ))}
                    {list.length > 4 && <li><Link href={q({ view: "day", day: d })} className="text-xs text-violet-700">+{list.length - 4} more</Link></li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <div style={{ minWidth: Math.max(600, cols.length * 130) }}>
            <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: `3.5rem repeat(${cols.length}, minmax(0, 1fr))` }}>
              <div />
              {cols.map((c) => c.href
                ? <Link key={c.key} href={c.href} className={`px-2 py-2 text-sm border-l border-slate-200 ${c.today ? "text-violet-700 font-semibold" : "text-slate-700"}`}>{c.head}</Link>
                : <div key={c.key} className="px-2 py-2 text-sm border-l border-slate-200 text-slate-700 truncate">{c.head} <span className="text-xs text-slate-400">{c.list.length || ""}</span></div>)}
            </div>
            {anyTasks && (
              <div className="grid border-b border-slate-200 bg-amber-50/30" style={{ gridTemplateColumns: `3.5rem repeat(${cols.length}, minmax(0, 1fr))` }}>
                <div className="pr-1.5 pt-1.5 text-right text-[11px] text-slate-400">Tasks</div>
                {view === "day"
                  ? <div className="flex flex-wrap gap-1 border-l border-slate-200 p-1" style={{ gridColumn: `span ${cols.length}` }}>{tasksOn(day).map((t) => <div key={t.id} className="w-56"><TaskChip t={t} me={user.id} linkCustomers={can(perms, "customers")} /></div>)}</div>
                  : cols.map((c) => <div key={c.key} className="space-y-0.5 border-l border-slate-200 p-1">{chips(c.key)}</div>)}
              </div>
            )}
            <div className="grid relative" style={{ gridTemplateColumns: `3.5rem repeat(${cols.length}, minmax(0, 1fr))` }}>
              <div>{Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                <div key={i} style={{ height: HOUR_PX }} className="text-[11px] text-slate-400 text-right pr-1.5 -mt-1.5">{((START_HOUR + i + 11) % 12) + 1}{START_HOUR + i < 12 ? "am" : "pm"}</div>))}</div>
              {cols.map((col) => {
                const list = col.list;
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
                const nowMin = col.today ? azMinutes(new Date()) : -1;
                return (
                  <div key={col.key} data-drop-day={canMove ? (view === "day" ? day : col.key) : undefined} data-drop-rep={canMove && view === "day" && !session.user.role.ownRecordsOnly ? col.key : undefined}
                    data-start-hour={START_HOUR} data-hour-px={HOUR_PX}
                    className={`relative border-l border-slate-200 ${col.today && view === "week" ? "bg-violet-50/30" : ""}`} style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}>
                    {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => <div key={i} className="border-t border-slate-100" style={{ height: HOUR_PX }} />)}
                    {nowMin >= START_HOUR * 60 && nowMin < END_HOUR * 60 && <div className="absolute inset-x-0 border-t-2 border-red-500 z-10" style={{ top: ((nowMin - START_HOUR * 60) / 60) * HOUR_PX }} />}
                    {list.map((a) => {
                      // In a rep's own column (Day view), an appointment they're only shadowing shows as an outline.
                      const riding = view === "day" && col.key !== "none" && (a.assignedToId ?? "none") !== col.key;
                      const s = Math.max(azMinutes(a.startAt), START_HOUR * 60);
                      const mins = Math.max(30, (a.endAt.getTime() - a.startAt.getTime()) / 60_000);
                      const c = color(a.assignedToId);
                      const faded = a.status === "no_show";
                      return (
                        <Link key={a.id} href={apptHref(a)} draggable={!riding && movable(a)} data-appt={!riding && movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} title={`${time(a.startAt)}–${time(a.endAt)} ${a.customer.displayName} · ${a.assignedTo?.name ?? "No rep yet"}${shadowNote(a)} · ${a.status}`}
                          className={`absolute rounded-md px-1.5 py-1 text-[11px] leading-tight overflow-hidden shadow-sm hover:z-20 hover:shadow-md ${riding ? "bg-white border-2 border-dashed" : "text-white"} ${!riding && movable(a) ? "cursor-grab active:cursor-grabbing" : ""} ${faded ? "opacity-50 line-through" : ""} ${a.assignedToId || riding ? "" : "ring-2 ring-amber-400"}`}
                          style={{ top: ((s - START_HOUR * 60) / 60) * HOUR_PX + 1, height: (mins / 60) * HOUR_PX - 2, left: `calc(${lane.get(a.id)! * width}% + 2px)`, width: `calc(${width}% - 4px)`, ...(riding ? { borderColor: color(col.key), color: color(col.key) } : { background: c }) }}>
                          <p className="font-semibold truncate">{time(a.startAt)} {a.customer.displayName}</p>
                          <p className="truncate opacity-90">{riding ? `Shadowing ${a.assignedTo?.name ?? "(no rep yet)"}` : `${a.assignedTo?.name ?? "No rep yet"}${shadowNote(a)}`}{a.status === "confirmed" ? " · ✓" : a.status === "ran" ? " · ran" : ""}</p>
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
      {show === "unassigned" && can(perms, "scheduling", "edit") && !session.user.role.ownRecordsOnly && appts.length > 0 && (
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
      {show && !appts.length && <p className="text-center text-slate-500 py-4">No {show === "unassigned" ? "appointments without a rep" : `${show} appointments`} in this view.</p>}
      <p className="text-xs text-slate-500">Colours are reps; an amber outline means no rep yet; a dashed outline means that rep is shadowing. ✓ = confirmed. Click an appointment to open the customer{canMove ? "; drag it to move it (in Day view, drop it in another rep's column to reassign)" : ""}.</p>
    </div>
  );
}
