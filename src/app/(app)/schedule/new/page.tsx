import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listReps } from "@/lib/reps";
import { pickableReps } from "@/lib/rep-pick";
import { ymd } from "@/lib/day-map";
import { customerScope } from "@/lib/scope";
import { formWhen, canEditEvent, canBookTimeOffFor } from "@/lib/calendar-items";
import { TimeSelect } from "@/components/time-select";
import { LiveBookingMap } from "@/components/live-booking-map";
import { CustomerField, type CustomerHit } from "@/components/schedule/customer-field";
import { bookCustomerAppointmentAction, saveTaskAction, saveEventAction, saveTimeOffAction } from "../actions";

const TYPES = { appointment: "Sales appointment", task: "Task", event: "Event", timeoff: "Time off" } as const;
type Type = keyof typeof TYPES;
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";
const lab = "block space-y-1 text-sm font-medium text-slate-700";

/** The forms behind the Calendar's + button: sales appointment (existing customer), task, event, time off. Also edits. */
export default async function NewCalendarItem({ searchParams }: { searchParams: Promise<{ type?: string; day?: string; id?: string; customer?: string; error?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const sp = await searchParams;
  const type: Type = sp.type && sp.type in TYPES ? (sp.type as Type) : "appointment";
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const canBook = can(perms, "scheduling", "create");
  const manager = !user.role.ownRecordsOnly && can(perms, "scheduling", "edit");
  const id = sp.id ?? "";
  const self = `/schedule/new?${new URLSearchParams(Object.entries({ type, day, id, customer: sp.customer }).filter(([, v]) => v) as [string, string][])}`;

  const team = await db.user.findMany({ where: { deletedAt: null, active: true, role: { key: { notIn: ["installer", "pergola_installer"] } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });

  // Editing: load what's there.
  const [task, event, off] = await Promise.all([
    type === "task" && id ? db.task.findUnique({ where: { id }, include: { assignees: true, customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true, billingZip: true } } } }) : null,
    type === "event" && id ? db.calendarEvent.findUnique({ where: { id }, include: { people: { select: { id: true } } } }) : null,
    type === "timeoff" && id ? db.timeOff.findUnique({ where: { id } }) : null,
  ]);
  if (id && !task && !event && !off) notFound();
  if (event && !canEditEvent(session, event.createdById)) notFound();
  if (off && !canBookTimeOffFor(session, off.userId)) notFound();
  if (task && user.role.ownRecordsOnly && task.createdById !== user.id && !task.assignees.some((a) => a.userId === user.id)) notFound();

  const asHit = (c: { id: string; displayName: string; billingStreet1: string | null; billingCity: string | null; billingZip: string | null } | null | undefined): CustomerHit | null =>
    c ? { id: c.id, name: c.displayName, street: c.billingStreet1 ?? "", city: c.billingCity ?? "", zip: c.billingZip ?? "" } : null;
  const preCustomer = sp.customer ? await db.customer.findFirst({ where: { id: sp.customer, AND: [customerScope(session)] }, select: { id: true, displayName: true, billingStreet1: true, billingCity: true, billingZip: true } }) : null;

  const tabs = (Object.keys(TYPES) as Type[]).filter((t) => (t === "appointment" || t === "event" ? canBook : true));
  if (!tabs.includes(type)) notFound();
  const editing = !!id;
  const title = `${editing ? "Edit" : "New"} ${TYPES[type].toLowerCase()}`;

  const peoplePicker = (picked: string[], hint: string) => (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-slate-700">Who&apos;s on it <span className="font-normal text-slate-500">({hint})</span></legend>
      <div className="flex flex-wrap gap-1.5">
        {team.map((u) => (
          <label key={u.id} className="cursor-pointer select-none rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-100 has-[:checked]:text-violet-900">
            <input type="checkbox" name="people" value={u.id} defaultChecked={picked.includes(u.id)} className="sr-only" />{u.name}{u.id === user.id ? " (me)" : ""}
          </label>
        ))}
      </div>
    </fieldset>
  );

  /** All day (with a last day for trips) or a start and end time on one day. Ticking All day swaps the fields (CSS only). */
  const whenFields = (w: { day: string; endDay: string; start: string; end: string }, allDay: boolean) => (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <input id="allDay" type="checkbox" name="allDay" value="1" defaultChecked={allDay} className="peer h-5 w-5 align-middle accent-violet-700" />
      <label htmlFor="allDay" className="ml-2 align-middle text-base font-medium text-slate-800">All day</label>
      <div className="mt-3 grid grid-cols-2 gap-3 peer-checked:[&_.allday]:block peer-checked:[&_.timed]:hidden">
        <label className={lab}><span>Date</span><input type="date" name="day" defaultValue={w.day} required className={field} /></label>
        <label className={`${lab} allday hidden`}><span>Through</span><input type="date" name="endDay" defaultValue={w.endDay} className={field} /></label>
        <span className="timed" />
        <label className={`${lab} timed`}><span>Starts</span><input type="time" name="start" defaultValue={w.start} step={900} className={field} /></label>
        <label className={`${lab} timed`}><span>Ends</span><input type="time" name="end" defaultValue={w.end} step={900} className={field} /></label>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      <Link href={`/schedule${day === today ? "" : `?day=${day}`}`} className="text-sm text-violet-700 hover:underline">← Calendar</Link>
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      {!editing && (
        <nav className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
          {tabs.map((t) => (
            <Link key={t} href={`/schedule/new?type=${t}&day=${day}`} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-center text-sm ${t === type ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600"}`}>{TYPES[t]}</Link>
          ))}
        </nav>
      )}
      {sp.error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{sp.error}</p>}

      {type === "appointment" && (
        <form action={bookCustomerAppointmentAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <input type="hidden" name="back" value={self} />
          <div className="space-y-1"><p className="text-sm font-medium text-slate-700">Customer</p><CustomerField initial={asHit(preCustomer)} required /></div>
          {!user.role.ownRecordsOnly && <p className="text-sm text-slate-500">Someone new? <Link href={`/leads?add=1&apptDate=${day}`} className="font-medium text-violet-700 hover:underline">Book a new lead</Link> instead.</p>}
          <div className="grid grid-cols-2 gap-3">
            <label className={lab}><span>Date</span><input type="date" name="day" defaultValue={day} min={today} required className={field} /></label>
            <label className={lab}><span>Time</span><TimeSelect name="time" defaultValue="10:00" required className={field} /></label>
            <label className={lab}><span>Length</span><select name="minutes" defaultValue="90" className={field}><option value="60">1 hr</option><option value="90">1.5 hr</option><option value="120">2 hr</option></select></label>
            {user.role.ownRecordsOnly ? <div className={lab}><span className="block">Rep</span><span className="block py-2.5 text-base text-slate-900">You</span></div> : <label className={lab}><span>Rep</span><select name="repId" defaultValue="" className={field}><option value="">No rep yet</option>{pickableReps(await listReps()).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
          </div>
          <label className={lab}><span>Lead source <span className="font-normal text-slate-500">(needed if the customer doesn&apos;t have one yet)</span></span>
            <select name="source" defaultValue="" className={field}><option value="">Keep the customer&apos;s source</option>
              {(await db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" }, select: { name: true } })).map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
          <label className={lab}><span>Notes</span><input name="notes" placeholder="Gate code, what they want…" className={field} /></label>
          <LiveBookingMap dateField="day" />
          <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">Book appointment</button>
        </form>
      )}

      {type === "task" && (() => {
        const w = task ? { day: ymd(task.dueAt), time: task.hasTime ? task.dueAt.toLocaleTimeString("en-GB", { timeZone: "America/Phoenix", hour: "2-digit", minute: "2-digit", hour12: false }) : "" } : { day, time: "" };
        return (
          <form action={saveTaskAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="back" value={self} /><input type="hidden" name="id" value={id} />
            <label className={lab}><span>What needs doing?</span><input name="title" required autoFocus={!editing} defaultValue={task?.title} placeholder="e.g. Call back about HOA approval" className={field} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className={lab}><span>Due</span><input type="date" name="day" defaultValue={w.day} required className={field} /></label>
              <label className={lab}><span>Time <span className="font-normal text-slate-500">(optional)</span></span><input type="time" name="time" defaultValue={w.time} step={900} className={field} /></label>
            </div>
            <div className="space-y-1"><p className="text-sm font-medium text-slate-700">Customer <span className="font-normal text-slate-500">(optional)</span></p><CustomerField initial={asHit(task?.customer ?? preCustomer)} /></div>
            {peoplePicker(task?.assignees.map((a) => a.userId) ?? [], "you're on it already; add teammates")}
            <label className={lab}><span>Notes</span><textarea name="notes" rows={3} defaultValue={task?.notes ?? ""} className={field} /></label>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">{editing ? "Save task" : "Add task"}</button>
          </form>
        );
      })()}

      {type === "event" && (() => {
        const w = event ? formWhen(event) : { day, endDay: day, start: "09:00", end: "10:00" };
        return (
          <form action={saveEventAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="back" value={self} /><input type="hidden" name="id" value={id} />
            <label className={lab}><span>Event name</span><input name="title" required autoFocus={!editing} defaultValue={event?.title} placeholder="e.g. Sales meeting, Training, Ride-along" className={field} /></label>
            {whenFields(w, event?.allDay ?? false)}
            <label className={lab}><span>Where <span className="font-normal text-slate-500">(optional)</span></span><input name="location" defaultValue={event?.location ?? ""} placeholder="Office, Zoom link, address…" className={field} /></label>
            {peoplePicker(event?.people.map((p) => p.id) ?? [], "leave empty for the whole team")}
            <label className={lab}><span>Notes</span><textarea name="notes" rows={3} defaultValue={event?.notes ?? ""} className={field} /></label>
            <p className="text-xs text-slate-500">Booking a home show or booth for the events team? Use <Link href="/events" className="text-violet-700 hover:underline">Events</Link> so ambassadors can sign up.</p>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">{editing ? "Save event" : "Add event"}</button>
          </form>
        );
      })()}

      {type === "timeoff" && (() => {
        const w = off ? formWhen(off) : { day, endDay: day, start: "", end: "" };
        return (
          <form action={saveTimeOffAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="back" value={self} /><input type="hidden" name="id" value={id} />
            {manager ? (
              <label className={lab}><span>Who&apos;s off</span>
                <select name="userId" defaultValue={off?.userId ?? user.id} className={field}>{team.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === user.id ? " (me)" : ""}</option>)}</select></label>
            ) : <input type="hidden" name="userId" value={user.id} />}
            {whenFields(w, off?.allDay ?? true)}
            <label className={lab}><span>Reason <span className="font-normal text-slate-500">(optional)</span></span><input name="reason" defaultValue={off?.reason ?? ""} placeholder="Vacation, doctor, family…" className={field} /></label>
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">A sales rep&apos;s time off takes their spot out of Open slots and online booking, and they can&apos;t be given appointments while they&apos;re off.</p>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">{editing ? "Save time off" : "Book time off"}</button>
          </form>
        );
      })()}
    </div>
  );
}
