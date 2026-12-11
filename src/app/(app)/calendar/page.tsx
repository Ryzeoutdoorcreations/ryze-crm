import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, canConfirmAppointments, CONFIRM_STATUSES } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { listReps } from "@/lib/reps";
import { STATUS_WORDS, UNCONFIRMED_PILL, statusWords } from "@/lib/leads";
import { AppointmentStatusButtons } from "@/components/offline/appointment-status-buttons";
import { AssignRep } from "@/components/assign-rep";
import { regionOf } from "@/lib/geo";
import { dayMap } from "@/lib/day-map";
import { appointmentScope, myAppointments } from "@/lib/scope";
import { ShadowPicker } from "@/components/shadow-picker";
import { DayMapPanel } from "@/components/day-map-panel";
import { splitQualifyingNote } from "@/lib/qualify";

const TZ = "America/Phoenix";
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
/** Midnight in Arizona (always UTC-7) for a YYYY-MM-DD day. */
const azMidnight = (day: string) => new Date(`${day}T00:00:00-07:00`);
const addDays = (day: string, n: number) => ymd(new Date(azMidnight(day).getTime() + n * 86_400_000 + 12 * 3_600_000));

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-sky-100 text-sky-800", confirmed: "bg-teal-100 text-teal-800", ran: "bg-green-100 text-green-800",
  no_show: "bg-amber-100 text-amber-800", cancelled: "bg-slate-200 text-slate-600 line-through",
};
const NEXT: Record<string, (keyof typeof STATUS_WORDS)[]> = {
  scheduled: ["confirmed", "unconfirmed", "ran", "no_show", "cancelled"], confirmed: ["ran", "no_show", "cancelled"],
  ran: [], no_show: ["scheduled"], cancelled: ["scheduled"],
};
/** An "Unconfirmed issued" appointment can still be confirmed if the customer answers later. */
const nextFor = (a: { status: string; unconfirmedIssued: boolean }) => a.status === "confirmed" && a.unconfirmedIssued ? ["confirmed", ...NEXT.confirmed] : NEXT[a.status] ?? [];
const BUTTON_LABEL: Record<string, string> = { confirmed: "Confirm", unconfirmed: "Unconfirmed issued", ran: "Ran", no_show: "No-show", cancelled: "Cancel", scheduled: "Reopen" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ day?: string; rep?: string; days?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const own = session.user.role.ownRecordsOnly;
  const sp = await searchParams;
  // Assign Sales Appointment is the office's screen. Sales Reps get their own calendar instead (David 2026-12-05),
  // so old links and phone alerts (/calendar?day=…&rep=mine) still land on the right day.
  if (own) redirect(`/schedule${/^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? `?day=${sp.day}` : ""}`);
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const span = sp.days === "1" ? 1 : 7;
  const rep = sp.rep === "mine" ? user.id : sp.rep === "none" ? null : sp.rep || undefined;
  const from = azMidnight(day), to = azMidnight(addDays(day, span));
  const tomorrow = addDays(today, 1);
  // Office staff confirm each appointment with the customer before it gets a rep (David, 2026-12-02).
  const [appts, reps, tomorrowOpen, map, tomorrowUnconfirmed] = await Promise.all([
    db.appointment.findMany({ where: { ...appointmentScope(session), customer: { isTest: false }, startAt: { gte: from, lt: to }, ...(rep === null ? { assignedToId: null } : rep !== undefined ? { AND: [myAppointments(rep)] } : {}) }, orderBy: { startAt: "asc" },
      include: { assignedTo: { select: { name: true } }, shadows: { select: { id: true, name: true }, orderBy: { name: "asc" } }, opportunity: { select: { id: true, stage: { select: { name: true } } } },
        customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true } } } }),
    listReps(),
    db.appointment.count({ where: { ...appointmentScope(session), customer: { isTest: false }, assignedToId: null, status: "confirmed", startAt: { gte: azMidnight(tomorrow), lt: azMidnight(addDays(tomorrow, 1)) } } }),
    dayMap({ scope: appointmentScope(session), day, rep: sp.rep === "mine" ? user.id : sp.rep }),
    db.appointment.count({ where: { ...appointmentScope(session), customer: { isTest: false }, status: "scheduled", startAt: { gte: azMidnight(tomorrow), lt: azMidnight(addDays(tomorrow, 1)) } } }),
  ]);
  const edit = can(perms, "scheduling", "edit");
  const confirmOk = canConfirmAppointments(perms, user.role.key);
  const days = Array.from({ length: span }, (_, i) => addDays(day, i));
  const q = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ day, rep: sp.rep, days: sp.days, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/calendar?${p}`;
  };
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Assign Sales Appointment</h1>
        <div className="flex flex-wrap gap-2 text-sm items-center">
          <Link href={q({ day: addDays(day, -span) })} className="rounded-md border border-slate-300 bg-white px-3 py-1">← Back</Link>
          <Link href={q({ day: today })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Today</Link>
          <Link href={q({ day: addDays(day, span) })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Next →</Link>
          <Link href={`/calendar/map?day=${day}`} className="rounded-md border border-violet-300 bg-violet-50 px-3 py-1 text-violet-800">Map</Link>
          <form action="/calendar" className="flex gap-1">
            {sp.rep && <input type="hidden" name="rep" value={sp.rep} />}{sp.days && <input type="hidden" name="days" value={sp.days} />}
            <input type="date" name="day" defaultValue={day} className="rounded-md border border-slate-300 px-2 py-1" />
            <button className="rounded-md border border-slate-300 bg-white px-2">Go</button>
          </form>
        </div>
      </div>
      {tomorrowOpen > 0 && (
        <Link href={`/calendar?day=${tomorrow}&days=1&rep=none`} className="block rounded-md bg-amber-50 border border-amber-300 px-4 py-2 text-sm text-amber-900">
          {tomorrowOpen} appointment{tomorrowOpen === 1 ? "" : "s"} tomorrow still need{tomorrowOpen === 1 ? "s" : ""} a rep. Assign them →</Link>
      )}
      {tomorrowUnconfirmed > 0 && (
        <Link href={`/calendar?day=${tomorrow}&days=1`} className="block rounded-md bg-sky-50 border border-sky-300 px-4 py-2 text-sm text-sky-900">
          {tomorrowUnconfirmed} appointment{tomorrowUnconfirmed === 1 ? "" : "s"} tomorrow {tomorrowUnconfirmed === 1 ? "isn't" : "aren't"} confirmed with the customer yet. Confirm (or mark Unconfirmed issued), then assign a rep →</Link>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href={q({ days: "1" })} className={chip(span === 1)}>Day</Link>
        <Link href={q({ days: undefined })} className={chip(span === 7)}>Week</Link>
        <span className="w-4" />
        <Link href={q({ rep: undefined })} className={chip(!sp.rep)}>Everyone</Link>
        <Link href={q({ rep: "none" })} className={chip(sp.rep === "none")}>No rep yet</Link>
        <Link href={q({ rep: "mine" })} className={chip(sp.rep === "mine")}>Mine</Link>
        {reps.map((r) => <Link key={r.id} href={q({ rep: r.id })} className={chip(sp.rep === r.id)}>{r.name}</Link>)}
      </div>

      <details open className="bg-white rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">Map for {map.dayLabel}</summary>
        <div className="mt-3"><DayMapPanel data={map} compact mapHeight={340} /></div>
      </details>

      {days.map((d) => {
        const list = appts.filter((a) => ymd(a.startAt) === d);
        if (span > 1 && !list.length) return null;
        return (
          <section key={d} className="space-y-2">
            <h2 className={`font-semibold ${d === today ? "text-violet-700" : "text-slate-700"}`}>
              {azMidnight(d).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" })}{d === today ? " · Today" : ""}
              {list.length > 0 && <Link href={`/calendar/map?day=${d}`} className="ml-3 text-sm font-normal text-violet-700 hover:underline">map</Link>}</h2>
            <ul className="space-y-2">
              {list.map((a) => (
                <li key={a.id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-x-4 gap-y-2 items-baseline">
                  <span className="font-mono text-sm text-slate-700 w-32">
                    {a.startAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}–{a.endAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}</span>
                  <Link href={`/customers/${a.customer.id}?appt=${a.id}`} className="font-semibold text-slate-900 hover:text-violet-700">{a.customer.displayName}</Link>
                  {a.customer.phone && <a href={`tel:${a.customer.phone}`} className="text-violet-700 text-sm">{phone(a.customer.phone)}</a>}
                  <span className="text-sm text-slate-500">{[a.customer.billingStreet1, a.customer.billingCity].filter(Boolean).join(", ")}{a.customer.billingCity ? ` · ${regionOf(a.customer.billingCity)}` : ""}</span>
                  {a.status === "scheduled" && !a.assignedToId
                    ? <span className="text-sm text-sky-800">Confirm (or Unconfirmed issued) first, then assign a rep</span>
                    : edit && !own && (a.status === "scheduled" || a.status === "confirmed")
                    ? <AssignRep key={`${a.id}-${a.assignedToId ?? ""}`} appointmentId={a.id} repId={a.assignedToId} reps={reps} />
                    : <span className={`text-sm ${a.assignedTo ? "text-slate-600" : "text-amber-700"}`}>{a.assignedTo?.name ?? "No rep yet"}</span>}
                  {edit && !own && (a.status === "scheduled" || a.status === "confirmed")
                    ? <ShadowPicker key={`sh-${a.id}-${a.assignedToId ?? ""}-${a.shadows.map((x) => x.id).join()}`} appointmentId={a.id} primaryId={a.assignedToId} shadows={a.shadows} reps={reps} />
                    : a.shadows.length > 0 && <span className="text-sm text-indigo-700">{a.shadows.some((x) => x.id === user.id) ? "You're shadowing" : `+ ${a.shadows.map((x) => x.name).join(", ")} shadowing`}</span>}
                  <span className={`ml-auto text-xs rounded px-2 py-0.5 ${a.status === "confirmed" && a.unconfirmedIssued ? UNCONFIRMED_PILL : STATUS_STYLE[a.status] ?? ""}`}>{a.status === "confirmed" && a.unconfirmedIssued ? "⚠ " : ""}{statusWords(a)}</span>
                  {splitQualifyingNote(a.notes).qualifying && <p className="basis-full rounded-md bg-violet-50 px-2 py-1 text-sm text-violet-950"><span className="font-medium text-violet-800">Qualifying: </span>{splitQualifyingNote(a.notes).qualifying}</p>}
                  {splitQualifyingNote(a.notes).rest && <p className="basis-full whitespace-pre-wrap text-sm text-slate-600">{splitQualifyingNote(a.notes).rest}</p>}
                  <div className="basis-full flex flex-wrap gap-2 items-center">
                    {edit && (!own || a.assignedToId === user.id) && (
                      <AppointmentStatusButtons appointmentId={a.id} customer={a.customer.displayName} done={STATUS_WORDS}
                        buttons={nextFor(a).filter((s) => confirmOk || !CONFIRM_STATUSES.includes(s)).map((s) => ({ status: s, label: BUTTON_LABEL[s],
                          className: `rounded-md border px-2.5 py-1 text-xs ${s === "cancelled" || s === "no_show" ? "border-slate-300 text-slate-600" : s === "confirmed" ? "border-teal-700 bg-teal-700 font-medium text-white" : s === "unconfirmed" ? "border-amber-400 bg-amber-50 font-medium text-amber-900" : "border-teal-300 text-teal-800 hover:bg-teal-50"}` }))} />
                    )}
                    {a.opportunity && <span className="text-xs text-slate-500">Deal: {a.opportunity.stage.name}</span>}
                  </div>
                </li>
              ))}
              {!list.length && <li className="text-slate-500 text-sm py-6 text-center">Nothing booked.</li>}
            </ul>
          </section>
        );
      })}
      {span > 1 && !appts.length && <p className="text-center text-slate-500 py-10">No appointments this week. Book them from <Link href="/new-leads" className="text-violet-700">Lead pipeline</Link> or <Link href="/leads" className="text-violet-700">Book New Lead</Link>.</p>}
    </div>
  );
}
