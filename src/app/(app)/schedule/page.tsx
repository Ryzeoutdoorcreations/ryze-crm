import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { listReps } from "@/lib/reps";
import { regionOf } from "@/lib/geo";
import { addDays, azMidnight, colorForRep, dayMap, ymd } from "@/lib/day-map";
import { appointmentScope, hidePractice } from "@/lib/scope";
import { RepPicker } from "@/components/rep-picker";
import { ParamSelect } from "@/components/param-select";
import { AssignRep } from "@/components/assign-rep";
import { CalendarDnd } from "@/components/calendar-dnd";
import { can } from "@/lib/permissions";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CAL_KEYS, calCookieName, readCalMemory } from "@/lib/calendar-memory";
import { RememberFilters } from "@/components/schedule/remember-filters";
import { CalendarTabs } from "@/components/calendar-tabs";
import { TaskToolbar } from "@/components/task-toolbar";
import { tasksByDay, taskWhen } from "@/lib/tasks";
import { calendarItems, daysCovered } from "@/lib/calendar-items";
import { visitDays } from "@/lib/visits";
import { ItemCard, ItemChip, ItemBlock, type CalItem } from "@/components/schedule/calendar-item";
import { PlusMenu, type PlusOption } from "@/components/schedule/plus-menu";
import { followUpLabel } from "@/lib/follow-ups";
import { DayMapPanel } from "@/components/day-map-panel";
import { MonthPill } from "@/components/schedule/month-pill";
import { WeekStrip } from "@/components/schedule/week-strip";
import { FilterSheet } from "@/components/schedule/filter-sheet";
import { FitHeight } from "@/components/schedule/fit-height";
import { splitQualifyingNote } from "@/lib/qualify";
import { canStartNow } from "@/lib/appointment-start";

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

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ day?: string; view?: string; rep?: string; reps?: string; show?: string; sales?: string; tasks?: string; f?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const own = session.user.role.ownRecordsOnly;
  const sp = await searchParams;
  // Production people (no sales pipeline) land on the production side of the calendar.
  if (!sp.sales && !can(perms, "pipeline") && !can(perms, "leads") && can(perms, "production")) redirect("/production/calendar");
  // Coming back to the calendar (home tab, app restart): open it with the reps / view / filters picked last time.
  // Links inside the calendar carry f=1, so whatever is in the URL then wins (including "All reps").
  if (!sp.f && !sp.rep) {
    const saved = readCalMemory((await cookies()).get(calCookieName(user.id))?.value);
    const fill = CAL_KEYS.filter((k) => saved[k] && !sp[k]);
    if (fill.length) {
      const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string" && v) as [string, string][]);
      for (const k of fill) q.set(k, saved[k]!);
      q.set("f", "1");
      redirect(`/schedule?${q}`);
    }
  }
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
  // Sales Reps (David 2026-12-05): their own installs show on their calendar too, since they can't open the production calendar.
  // "Own" = jobs on a deal they own, or for a customer assigned to them.
  const installsFor = own ? db.visit.findMany({ where: { startAt: { lt: azMidnight(addDays(from, count)) }, OR: [{ endAt: { gt: azMidnight(from) } }, { endAt: null, startAt: { gte: azMidnight(from) } }],
    job: { customer: { isTest: false }, stage: { isLost: false }, OR: [{ opportunity: { ownerId: user.id } }, { customer: { assignedToId: user.id } }] } },
    orderBy: { startAt: "asc" }, take: 300,
    select: { id: true, title: true, allDay: true, startAt: true, endAt: true, completedAt: true,
      job: { select: { number: true, title: true, customerId: true, customer: { select: { displayName: true } }, property: { select: { city: true } } } } } }) : Promise.resolve([]);
  const [appts, reps, taskMap, map, extra, installs] = await Promise.all([
    db.appointment.findMany({ where: { ...appointmentScope(session), status: { not: "cancelled" }, startAt: { gte: azMidnight(from), lt: azMidnight(addDays(from, count)) }, AND: [repWhere, show ? SHOW[show] : {}, hidePractice(session.user.id)] },
      orderBy: { startAt: "asc" }, take: 1500,
      include: { assignedTo: { select: { id: true, name: true } }, shadows: { select: { id: true, name: true } },
        customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true } }, opportunity: { select: { property: { select: { street1: true, city: true } } } } } }),
    listReps(),
    tasksByDay(session, from, count, sp.tasks === "all"),
    view === "map" ? dayMap({ scope: appointmentScope(session), day, rep: picked.length === 1 ? picked[0] : undefined }) : Promise.resolve(null),
    calendarItems(session, from, count),
    installsFor,
  ]);
  type Appt = (typeof appts)[number];
  // Tasks, events and time off, by Arizona day (David, 2026-12-02: shown in the calendar itself, not in a strip above it).
  const itemsByDay = new Map<string, CalItem[]>();
  const put = (d: string, i: CalItem) => itemsByDay.set(d, [...(itemsByDay.get(d) ?? []), i]);
  const nowDay = ymd(new Date());
  for (const [d, list] of taskMap) for (const t of list) {
    const overdue = !t.completedAt && ymd(t.dueAt) < nowDay;
    put(d, { key: `t${t.id}`, kind: "task", id: t.id, title: t.title, allDay: !t.hasTime, startMin: t.hasTime ? azMinutes(t.dueAt) : 0, mins: 30,
      when: overdue ? `Was due ${taskWhen(t.dueAt, t.hasTime)}` : t.hasTime ? `Due ${clock(t.dueAt)}` : "Any time today",
      people: [t.createdById, ...t.assignees.map((a) => a.userId)], sub: t.followUp ? t.notes ?? undefined : t.customer?.displayName, label: t.followUp ? followUpLabel(t.followUp) : undefined, done: !!t.completedAt, overdue });
  }
  for (const e of extra.events) for (const d of daysCovered(e, from, count))
    put(d, { key: `e${e.id}`, kind: "event", id: e.id, title: e.title, ...(e.meeting ? { href: `/meetings/${e.meeting.id}`, label: "📹 Video meeting" } : {}), allDay: e.allDay, startMin: e.allDay ? 0 : azMinutes(e.startAt), mins: (e.endAt.getTime() - e.startAt.getTime()) / 60_000,
      when: e.allDay ? "All day" : `${clock(e.startAt)} – ${clock(e.endAt)}`, people: e.people.length ? e.people.map((p) => p.id) : "all",
      sub: [e.location, e.people.length ? e.people.map((p) => p.name.split(" ")[0]).join(", ") : "Whole team"].filter(Boolean).join(" · ") });
  for (const o of extra.timeOff) for (const d of daysCovered(o, from, count)) {
    const whole = o.allDay || (ymd(o.startAt) < d && ymd(o.endAt) > d);
    put(d, { key: `o${o.id}`, kind: "timeoff", id: o.id, title: o.source === "google" ? `${o.user.name} busy` : `${o.user.name} off`, allDay: whole, startMin: whole ? 0 : azMinutes(o.startAt), mins: (o.endAt.getTime() - o.startAt.getTime()) / 60_000,
      when: whole ? "All day" : `${clock(o.startAt)} – ${clock(o.endAt)}`, people: [o.userId], sub: o.source === "google" ? "Google Calendar" : [o.reason, o.seriesId ? "Repeats · tap to change or remove" : ""].filter(Boolean).join(" · ") || undefined });
  }
  for (const v of installs) {
    if (!v.startAt || !v.job) continue;
    const span = visitDays(v.startAt, v.endAt);
    for (const [n, d] of span.entries()) {
      if (d < from || d >= addDays(from, count)) continue;
      const whole = v.allDay || span.length > 1 || !v.endAt;
      put(d, { key: `i${v.id}${d}`, kind: "install", id: v.id, title: v.job.customer.displayName, allDay: whole, startMin: whole ? 0 : azMinutes(v.startAt),
        mins: v.endAt ? (v.endAt.getTime() - v.startAt.getTime()) / 60_000 : 60, href: `/customers/${v.job.customerId}`,
        when: whole ? (span.length > 1 ? `All day · day ${n + 1} of ${span.length}` : "All day") : `${clock(v.startAt)} – ${clock(v.endAt!)}`,
        people: [user.id], sub: [`Job #${v.job.number}`, [v.title, v.job.title].find((x) => x && !/^install$/i.test(x)), v.job.property?.city].filter(Boolean).join(" · "), done: !!v.completedAt });
    }
  }
  const pickedSet = new Set(pickedIds);
  /** With reps picked in the filters, only their items (and whole-team events) show. */
  const shown = (i: CalItem) => !pickedSet.size || i.people === "all" || i.people.some((x) => pickedSet.has(x));
  const itemsOn = (d: string) => (itemsByDay.get(d) ?? []).filter(shown).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startMin - b.startMin);
  const chips = (d: string) => itemsOn(d).map((i) => <ItemChip key={i.key} i={i} />);
  const byDay = new Map<string, Appt[]>();
  for (const a of appts) { const k = ymd(a.startAt); byDay.set(k, [...(byDay.get(k) ?? []), a]); }
  const color = (id: string | null) => colorForRep(reps, id);

  const q = (o: Record<string, string | undefined>) => `/schedule?${new URLSearchParams(Object.entries({ view: view === "day" ? undefined : view, day: day === today ? undefined : day, reps: picked.join(",") || undefined, show: show || undefined, sales: sp.sales || undefined, tasks: sp.tasks || undefined, f: "1", ...o }).filter(([, v]) => v) as [string, string][])}`;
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
        <Link prefetch={false} href={apptHref(a)} draggable={false} className="flex gap-2.5 p-2.5">
          <span className={`w-1.5 shrink-0 self-stretch rounded-full ${a.status === "confirmed" && a.unconfirmedIssued ? "bg-amber-500" : STATUS_BAR[a.status] ?? "bg-violet-600"}`} />
          <span className={`min-w-0 flex-1 space-y-0.5 ${done ? "opacity-70" : ""}`}>
            <span className={`block font-bold leading-tight text-slate-900 ${a.status === "no_show" ? "line-through" : ""}`}>{a.customer.displayName}</span>
            {/* Compact (David 2026-12-10, more appointments on screen): time first on one line; "Sales appointment" is implied. */}
            <span className="block text-sm font-medium leading-snug text-slate-800">{time(a.startAt)} – {time(a.endAt)}</span>
            {(a.type !== "sales" || a.status !== "scheduled") && <span className="block text-xs leading-snug text-slate-600">{[a.type !== "sales" ? TYPE_LABEL[a.type] ?? a.type : "", a.status !== "scheduled" ? (a.status === "confirmed" && a.unconfirmedIssued ? "⚠ Unconfirmed issued" : STATUS_LABEL[a.status] ?? a.status) : ""].filter(Boolean).join(" · ")}</span>}
            {address(a) && <span className="block text-xs leading-snug text-slate-600 line-clamp-2">{address(a)}{a.customer.billingCity ? ` · ${regionOf(a.customer.billingCity)}` : ""}</span>}
            {splitQualifyingNote(a.notes).qualifying && <span className="block text-xs leading-snug text-violet-800 line-clamp-2">{splitQualifyingNote(a.notes).qualifying}</span>}
            {splitQualifyingNote(a.notes).rest && <span className="block text-xs italic leading-snug text-slate-700 line-clamp-2">📝 {splitQualifyingNote(a.notes).rest}</span>}
            {withRep && (
              <span className={`flex items-center gap-1.5 text-sm ${a.assignedTo ? "text-slate-700" : "font-medium text-amber-700"}`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(a.assignedToId) }} />{a.assignedTo?.name ?? "No rep yet"}{shadowNote(a)}
              </span>
            )}
            {!withRep && riding && <span className="block text-xs font-medium text-indigo-700">Shadowing {a.assignedTo?.name ?? "(no rep yet)"}</span>}
            {!withRep && !riding && a.shadows.length > 0 && <span className="block text-xs text-indigo-700">+ {a.shadows.map((x) => x.name.split(" ")[0]).join(", ")} shadowing</span>}
          </span>
        </Link>
        {/* Quick Start for the rep's own appointment today (David 2026-12-20). */}
        {a.assignedToId === user.id && !riding && (a.startedAt
          ? <div className="border-t border-slate-100 px-3 py-1.5 text-xs font-semibold text-green-800">▶ Started {time(a.startedAt)}</div>
          : canStartNow(a) && <div className="border-t border-slate-100 p-2"><Link prefetch={false} href={`/start/${a.id}?from=calendar`} draggable={false}
            className="block rounded-lg bg-green-600 px-3 py-2 text-center text-sm font-semibold text-white shadow-sm active:bg-green-800">▶ Start appointment</Link></div>)}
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
  // Items for people without a column (office staff, setters) go in a Team column at the front.
  const colIds = new Set(board.map((c) => c.id));
  const dayItems = itemsOn(day);
  const teamItems = dayItems.filter((i) => i.people !== "all" && !i.people.some((x) => colIds.has(x)));
  const columnItems = (id: string) => (id === "team" ? teamItems : id === "none" ? [] : dayItems.filter((i) => i.people === "all" || i.people.includes(id)));
  const columns: { id: string; name: string; list: Appt[] }[] = [...(teamItems.length ? [{ id: "team", name: own ? "Mine" : "Team", list: [] as Appt[] }] : []), ...board];
  /** Appointments and items in one column, all-day items first, then by time. */
  const merged = (list: Appt[], items: CalItem[], col?: string) => [
    ...items.filter((i) => i.allDay).map((i) => ({ at: -1, node: <ItemCard key={i.key} i={i} /> })),
    ...[...list.map((a) => ({ at: azMinutes(a.startAt), node: <Card key={a.id} a={a} col={col} withRep={!col} /> })),
      ...items.filter((i) => !i.allDay).map((i) => ({ at: i.startMin, node: <ItemCard key={i.key} i={i} /> }))].sort((x, y) => x.at - y.at),
  ].map((x) => x.node);

  const twoTabs = can(perms, "production");
  const segment = (v: View, text: string, wide = false) => (
    <Link key={v} href={q({ view: v === "day" ? undefined : v })} className={`${wide ? "hidden md:block" : ""} flex-1 rounded-md px-3 py-1.5 text-center text-sm md:flex-none md:px-4 ${view === v ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{text}</Link>
  );
  const strip = days.slice(0, 7).map((d) => ({ day: d, letter: label(d, { weekday: "narrow" }), n: Number(d.slice(8)), href: q({ day: d === today ? undefined : d }), count: (byDay.get(d) ?? []).length }));
  const book = can(perms, "leads", "create");
  const canCreate = can(perms, "scheduling", "create");
  const plusOptions: PlusOption[] = [
    ...(canCreate ? [{ key: "appointment", label: "Sales appointment", hint: "For a customer already in RyzeOS", href: `/schedule/new?type=appointment&day=${day}`, icon: "appt", tone: "bg-violet-100 text-violet-800" } as PlusOption] : []),
    { key: "followup", label: "Follow-up", hint: "Call, text or visit a client at a set time", href: `/schedule/new?type=followup&day=${day}`, icon: "follow", tone: "bg-rose-100 text-rose-800" },
    { key: "task", label: "Task", hint: "A to-do with a due date", href: `/schedule/new?type=task&day=${day}`, icon: "task", tone: "bg-amber-100 text-amber-800" },
    ...(canCreate ? [{ key: "event", label: "Event", hint: "Meeting, training, ride-along", href: `/schedule/new?type=event&day=${day}`, icon: "event", tone: "bg-sky-100 text-sky-800" } as PlusOption] : []),
    { key: "timeoff", label: "Book time off", hint: "Blocks the calendar and open slots", href: `/schedule/new?type=timeoff&day=${day}`, icon: "off", tone: "bg-slate-200 text-slate-700" },
  ];
  const legend = (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-violet-600" />Scheduled</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-green-600" />Confirmed</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-slate-400" />Ran</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-amber-500" />No-show</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border-2 border-dashed border-slate-300" />Shadowing</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-amber-500" />Task</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-sky-600" />Event</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-slate-400" />Time off</span>
            {own && <span className="flex items-center gap-1.5"><span className="h-3 w-1.5 rounded-full bg-emerald-600" />Install</span>}
          </p>
  );

  return (
    <div className="space-y-2">
      <RememberFilters userId={user.id} value={{ view: view === "day" ? undefined : view, reps: picked.join(",") || undefined, show: show || undefined, tasks: sp.tasks === "all" ? "all" : undefined }} />
      {/* Compact header (David 2026-12-10: the date picker took half the phone screen). Phone: two short rows + a slim week strip;
          iPad/computer: one row. The month grid only opens when the month pill is tapped. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <div className="order-1"><MonthPill day={day} today={today} base={q({ day: undefined })} /></div>
        <div className="order-2 ml-auto flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1 py-0.5 shadow-sm md:order-4 md:ml-0">
          <Link href={q({ day: undefined })} aria-label="Today" title="Today" className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><rect x="12.5" y="13" width="4" height="4" rx="0.5" fill="currentColor" stroke="none" /></svg>
          </Link>
          <FilterSheet active={filtersOn}>
            {!own && <RepPicker reps={reps.map((r) => ({ ...r, color: color(r.id) }))} selected={picked} />}
            <ParamSelect name="show" label="Show" value={show} options={[["", "All appointments"], ["assigned", "Assigned"], ["unassigned", "Not assigned"], ["upcoming", "Upcoming"], ["completed", "Completed"]]} />
            <TaskToolbar hideNew everyone={sp.tasks === "all"} toggleHref={(all) => q({ tasks: all ? "all" : undefined })} />
            <div className="border-t border-slate-100 pt-3">{legend}{view === "day" && canAssign && <p className="mt-1 text-xs text-slate-500">On iPad or computer, drag a card to another rep&apos;s column to reassign it.</p>}</div>
            {filtersOn && <Link href={q({ reps: undefined, show: undefined, tasks: undefined })} className="block text-sm text-violet-700 hover:underline">Clear filters</Link>}
            {!own && <Link href={`/calendar?day=${day}&days=1`} className="block border-t border-slate-100 pt-3 text-sm text-violet-700 hover:underline">Assign Sales Appointment (list with status buttons) →</Link>}
          </FilterSheet>
        </div>
        {/* Day / List / Map (Week and Month on bigger screens) */}
        <div className={`order-3 flex rounded-lg bg-slate-100 p-0.5 md:order-2 ${twoTabs ? "" : "flex-1 md:flex-none"}`}>
          {segment("day", "Day")}{segment("list", "List")}{segment("map", "Map")}{segment("week", "Week", true)}{segment("month", "Month", true)}
        </div>
        {twoTabs && <div className="order-4 ml-auto md:order-3"><CalendarTabs active="sales" sales production compact /></div>}
      </div>

      {view !== "month" && (
        <WeekStrip days={strip} selected={view === "week" ? "" : day} today={today} prevHref={q({ day: addDays(day, -7) })} nextHref={q({ day: addDays(day, 7) })} />
      )}

      {view === "day" && (
        <>
          <CalendarDnd>
            <div className="-mx-4 border-y border-slate-200 bg-slate-100 md:mx-0 md:rounded-xl md:border">
              <FitHeight min={240} className="flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain md:snap-none">
                {columns.map((c) => {
                  const mine = c.list.filter((a) => (c.id === "none" ? !a.assignedToId : a.assignedToId === c.id));
                  const items = columnItems(c.id);
                  const done = mine.filter((a) => a.status === "ran" || a.status === "no_show").length;
                  return (
                    <section key={c.id} data-drop-day={canAssign && c.id !== "team" ? day : undefined} data-drop-rep={canAssign && c.id !== "team" ? c.id : undefined} data-keep-time=""
                      className={`flex h-full min-h-0 flex-none snap-start flex-col border-r border-slate-200 last:border-r-0 ${columns.length === 1 ? "w-full md:max-w-md" : "w-[44vw] min-w-[10.5rem] max-w-[17rem] sm:w-64 sm:max-w-none"}`}>
                      <header className="z-10 flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.id === "none" ? "#f59e0b" : c.id === "team" ? "#94a3b8" : color(c.id) }} />
                        <span className={`min-w-0 flex-1 truncate font-semibold ${c.id === "none" ? "text-amber-800" : "text-slate-900"}`}>{c.name}</span>
                        {c.id !== "team" && <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-sm font-medium text-slate-700">{c.id === "none" ? mine.length : `${done}/${mine.length}`}</span>}
                      </header>
                      {/* Each column scrolls up and down on its own; the board only swipes sideways. pb-28 keeps the last card above the + and AXIS buttons. */}
                      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-y-contain p-2.5 pb-28 [-webkit-overflow-scrolling:touch]">
                        {merged(c.list, items, c.id)}
                        {!c.list.length && !items.length && <p className="pt-6 text-center text-sm text-slate-400">Nothing booked</p>}
                      </div>
                    </section>
                  );
                })}
                {!columns.length && <p className="m-auto text-slate-500">No reps match the filters.</p>}
              </FitHeight>
            </div>
          </CalendarDnd>
        </>
      )}

      {view === "list" && (
        <div className="space-y-5 pb-20">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const items = itemsOn(d);
            if (!list.length && !items.length && d !== day) return null;
            return (
              <section key={d} className="space-y-2">
                <h2 className={`text-sm font-semibold uppercase tracking-wide ${d === day ? "text-violet-700" : "text-slate-500"}`}>
                  {label(d, { weekday: "long", month: "short", day: "numeric" })}{d === today ? " · Today" : ""}<span className="ml-2 font-normal normal-case text-slate-400">{list.length || ""}</span></h2>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{merged(list, items)}</div>
                {!list.length && !items.length && <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-sm text-slate-500">Nothing booked.</p>}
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
                  <Link prefetch={false} href={q({ view: undefined, day: d })} className={`inline-flex w-6 h-6 items-center justify-center rounded-full text-xs ${d === today ? "bg-violet-700 text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-400"}`}>{Number(d.slice(8))}</Link>
                  {itemsOn(d).length > 0 && <div className="mt-1 space-y-0.5">{chips(d).slice(0, 3)}{itemsOn(d).length > 3 && <Link href={q({ view: "list", day: d })} className="block text-[11px] text-violet-700">+{itemsOn(d).length - 3} more</Link>}</div>}
                  <ul className="mt-1 space-y-0.5">
                    {list.slice(0, 4).map((a) => (
                      <li key={a.id} className="truncate text-xs">
                        <Link prefetch={false} href={apptHref(a)} draggable={movable(a)} data-appt={movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} className={`hover:underline ${movable(a) ? "cursor-grab" : ""}`}><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: color(a.assignedToId) }} />{time(a.startAt)} {a.customer.displayName}</Link>
                      </li>
                    ))}
                    {list.length > 4 && <li><Link prefetch={false} href={q({ view: undefined, day: d })} className="text-xs text-violet-700">+{list.length - 4} more</Link></li>}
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
                <Link key={d} prefetch={false} href={q({ view: undefined, day: d })} className={`px-2 py-2 text-sm border-l border-slate-200 ${d === today ? "text-violet-700 font-semibold" : "text-slate-700"}`}>
                  {label(d, { weekday: "short" })} <span className="text-slate-500">{label(d, { month: "numeric", day: "numeric" })}</span><span className="ml-1 text-xs text-slate-400">{(byDay.get(d) ?? []).length || ""}</span></Link>
              ))}
            </div>
            {days.some((d) => itemsOn(d).some((i) => i.allDay)) && (
              <div className="grid border-b border-slate-200" style={{ gridTemplateColumns: `3.5rem repeat(7, minmax(0, 1fr))` }}>
                <div className="pr-1.5 pt-1.5 text-right text-[11px] text-slate-400">All day</div>
                {days.map((d) => <div key={d} className="space-y-0.5 border-l border-slate-200 p-1">{itemsOn(d).filter((i) => i.allDay).map((i) => <ItemChip key={i.key} i={i} />)}</div>)}
              </div>
            )}
            <div className="grid relative" style={{ gridTemplateColumns: `3.5rem repeat(7, minmax(0, 1fr))` }}>
              <div>{Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                <div key={i} style={{ height: HOUR_PX }} className="text-[11px] text-slate-400 text-right pr-1.5 -mt-1.5">{((START_HOUR + i + 11) % 12) + 1}{START_HOUR + i < 12 ? "am" : "pm"}</div>))}</div>
              {days.map((d) => {
                const list = byDay.get(d) ?? [];
                const timed = itemsOn(d).filter((i) => !i.allDay);
                // Side-by-side lanes for overlapping appointments, tasks and events.
                const lanes: number[] = []; const lane = new Map<string, number>();
                const blocks = [...list.map((a) => ({ id: a.id, s: azMinutes(a.startAt), m: (a.endAt.getTime() - a.startAt.getTime()) / 60_000 })),
                  ...timed.map((i) => ({ id: i.key, s: i.startMin, m: i.mins }))].sort((x, y) => x.s - y.s);
                for (const b of blocks) {
                  let l = lanes.findIndex((end) => end <= b.s);
                  if (l < 0) { l = lanes.length; lanes.push(0); }
                  lanes[l] = b.s + Math.max(30, b.m);
                  lane.set(b.id, l);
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
                        <Link key={a.id} prefetch={false} href={apptHref(a)} draggable={movable(a)} data-appt={movable(a) ? a.id : undefined} data-start={a.startAt.toISOString()} title={`${time(a.startAt)}–${time(a.endAt)} ${a.customer.displayName} · ${a.assignedTo?.name ?? "No rep yet"}${shadowNote(a)} · ${a.status}`}
                          className={`absolute rounded-md px-1.5 py-1 text-[11px] leading-tight overflow-hidden shadow-sm hover:z-20 hover:shadow-md text-white ${movable(a) ? "cursor-grab active:cursor-grabbing" : ""} ${faded ? "opacity-50 line-through" : ""} ${a.assignedToId ? "" : "ring-2 ring-amber-400"}`}
                          style={{ top: ((s - START_HOUR * 60) / 60) * HOUR_PX + 1, height: (mins / 60) * HOUR_PX - 2, left: `calc(${lane.get(a.id)! * width}% + 2px)`, width: `calc(${width}% - 4px)`, background: color(a.assignedToId) }}>
                          <p className="font-semibold truncate">{time(a.startAt)} {a.customer.displayName}</p>
                          <p className="truncate opacity-90">{a.assignedTo?.name ?? "No rep yet"}{shadowNote(a)}{a.status === "confirmed" ? (a.unconfirmedIssued ? " · ⚠ unconf." : " · ✓") : a.status === "ran" ? " · ran" : ""}</p>
                          {a.customer.billingCity && <p className="truncate opacity-80">{a.customer.billingCity} · {regionOf(a.customer.billingCity)}</p>}
                        </Link>
                      );
                    })}
                    {timed.map((i) => {
                      const s = Math.max(i.startMin, START_HOUR * 60);
                      return <ItemBlock key={i.key} i={i} style={{ top: ((s - START_HOUR * 60) / 60) * HOUR_PX + 1, height: (Math.max(30, i.mins) / 60) * HOUR_PX - 2, left: `calc(${lane.get(i.key)! * width}% + 2px)`, width: `calc(${width}% - 4px)` }} />;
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
                <Link prefetch={false} href={`/customers/${a.customer.id}`} className="font-medium text-slate-900 hover:text-violet-700 min-w-40">{a.customer.displayName}</Link>
                <span className="text-slate-500 min-w-40">{a.customer.billingCity ? `${a.customer.billingCity} · ${regionOf(a.customer.billingCity)}` : "No address"}</span>
                <AssignRep key={`${a.id}-${a.assignedToId ?? ""}`} appointmentId={a.id} repId={a.assignedToId} reps={reps} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === "list" && legend}
      {(view === "week" || view === "month") && (
        <p className="text-xs text-slate-500">Colours are reps; an amber outline means no rep yet. ✓ = confirmed, ⚠ = unconfirmed issued (rep still goes). Click an appointment to open the customer{canMove ? "; drag it to move it" : ""}.</p>
      )}

      <PlusMenu options={plusOptions} footer={book ? { key: "lead", label: "New lead", hint: "Someone new: add them and book", href: `/leads?add=1&apptDate=${day}`, icon: "lead", tone: "bg-teal-100 text-teal-800" } : undefined} />
    </div>
  );
}
