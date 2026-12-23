import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listReps } from "@/lib/reps";
import { pickableReps } from "@/lib/rep-pick";
import { ymd } from "@/lib/day-map";
import { customerScope } from "@/lib/scope";
import { formWhen, canEditEvent, canBookTimeOffFor, seriesInfo } from "@/lib/calendar-items";
import { TimeOffWhen } from "@/components/schedule/time-off-when";
import { TimeSelect } from "@/components/time-select";
import { LiveBookingMap } from "@/components/live-booking-map";
import { CustomerField, type CustomerHit } from "@/components/schedule/customer-field";
import { AddressPick, type AddressOption } from "@/components/schedule/address-pick";
import { OpenSlotsPicker } from "@/components/slots/open-slots-picker";
import { canSeeSlots } from "@/lib/slot-access";
import { PROPERTY_ORDER } from "@/lib/properties";
import { FollowUpDay } from "@/components/schedule/follow-up-when";
import { FOLLOW_UP_HOW, FOLLOW_UP_ICON } from "@/lib/follow-ups";
import { addDays } from "@/lib/day-map";
import { canHostMeetings } from "@/lib/meetings-core";
import { bookCustomerAppointmentAction, scheduleFollowUpAction, saveTaskAction, saveEventAction, saveTimeOffAction } from "../actions";

const TYPES = { appointment: "Sales appointment", followup: "Follow-up", task: "Task", event: "Event", timeoff: "Time off" } as const;
type Type = keyof typeof TYPES;
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";
const lab = "block space-y-1 text-sm font-medium text-slate-700";

/** The forms behind the Calendar's + button: sales appointment (existing customer), client follow-up, task, event, time off. Also edits. */
export default async function NewCalendarItem({ searchParams }: { searchParams: Promise<{ type?: string; day?: string; id?: string; customer?: string; from?: string; appt?: string; error?: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const sp = await searchParams;
  const type: Type = sp.type && sp.type in TYPES ? (sp.type as Type) : "appointment";
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const canBook = can(perms, "scheduling", "create");
  const manager = !user.role.ownRecordsOnly && can(perms, "scheduling", "edit");
  const id = sp.id ?? "";
  const self = `/schedule/new?${new URLSearchParams(Object.entries({ type, day, id, customer: sp.customer, from: sp.from, appt: sp.appt }).filter(([, v]) => v) as [string, string][])}`;

  const team = await db.user.findMany({ where: { deletedAt: null, active: true, role: { key: { notIn: ["installer", "pergola_installer"] } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });

  // Editing: load what's there.
  const [task, event, off] = await Promise.all([
    type === "task" && id ? db.task.findUnique({ where: { id }, include: { assignees: true, customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true, billingZip: true } } } }) : null,
    type === "event" && id ? db.calendarEvent.findUnique({ where: { id }, include: { people: { select: { id: true } }, meeting: { select: { id: true } } } }) : null,
    type === "timeoff" && id ? db.timeOff.findUnique({ where: { id } }) : null,
  ]);
  if (id && !task && !event && !off) notFound();
  if (event?.meeting) redirect(`/meetings/new?id=${event.meeting.id}`);
  if (event && !canEditEvent(session, event.createdById)) notFound();
  if (off && (off.source === "google" || !canBookTimeOffFor(session, off.userId))) notFound();
  const offSeries = off ? await seriesInfo(off.seriesId, off.userId, off.startAt) : null;
  if (task && user.role.ownRecordsOnly && task.createdById !== user.id && !task.assignees.some((a) => a.userId === user.id)) notFound();

  const asHit = (c: { id: string; displayName: string; billingStreet1: string | null; billingCity: string | null; billingZip: string | null } | null | undefined): CustomerHit | null =>
    c ? { id: c.id, name: c.displayName, street: c.billingStreet1 ?? "", city: c.billingCity ?? "", zip: c.billingZip ?? "" } : null;
  const preCustomer = sp.customer ? await db.customer.findFirst({ where: { id: sp.customer, AND: [customerScope(session)] }, select: { id: true, displayName: true, assignedToId: true, billingStreet1: true, billingCity: true, billingZip: true,
    properties: { orderBy: PROPERTY_ORDER, select: { id: true, name: true, street1: true, city: true, zip: true } },
    opportunities: { where: { stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" }, take: 1, select: { id: true, title: true, stage: { select: { key: true, name: true } } } } } }) : null;
  // Booked from the customer's page (Ron, 2026-12-08): back goes to the customer, and booking returns there.
  const fromCustomer = sp.from === "customer" && !!preCustomer;
  const addresses: AddressOption[] = (preCustomer?.properties ?? []).map((p) => ({ id: p.id, street: p.street1 ?? "", city: p.city ?? "", zip: p.zip ?? "",
    label: [p.name, [p.street1, p.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Address" }));
  // An open deal still at the lead stage is this booking's deal. Further along (quoted, rehash…), new work usually means a new deal.
  const openDeal = type === "appointment" ? preCustomer?.opportunities[0] ?? null : null;
  const freshDeal = !!openDeal && ["new_lead", "contact_attempted"].includes(openDeal.stage.key);

  // Follow-up from an appointment card: the appointment's rep is the default "for" (managers can change it).
  const fromAppt = type === "followup" && sp.appt && preCustomer ? await db.appointment.findFirst({ where: { id: sp.appt, customerId: preCustomer.id }, select: { assignedToId: true } }) : null;

  const reps = type === "followup" && manager ? await listReps() : [];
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
      {fromCustomer ? <Link href={`/customers/${preCustomer!.id}`} className="text-sm text-violet-700 hover:underline">← {preCustomer!.displayName}</Link>
        : <Link href={`/schedule${day === today ? "" : `?day=${day}`}`} className="text-sm text-violet-700 hover:underline">← Calendar</Link>}
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      {!editing && !fromCustomer && (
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
          {fromCustomer && <input type="hidden" name="from" value="customer" />}
          <div className="space-y-1"><p className="text-sm font-medium text-slate-700">Customer</p><CustomerField initial={asHit(preCustomer)} required /></div>
          {!fromCustomer && <p className="text-sm text-slate-500">Someone new? <Link href={`/leads?add=1&apptDate=${day}`} className="font-medium text-violet-700 hover:underline">Book a new lead</Link> instead.</p>}
          {addresses.length > 1 && <label className={lab}><span>Which address?</span><AddressPick options={addresses} className={field} /></label>}
          {openDeal && (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-slate-700">Deal</legend>
              <label className="flex items-start gap-2 rounded-xl border border-slate-200 px-3 py-2.5 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-50">
                <input type="radio" name="deal" value="new" defaultChecked={!freshDeal} className="mt-1 h-4 w-4 accent-violet-700" />
                <span><span className="block text-base font-medium text-slate-900">New project</span><span className="block text-sm text-slate-500">Starts a new deal, Booked in the Lead pipeline</span></span></label>
              <label className="flex items-start gap-2 rounded-xl border border-slate-200 px-3 py-2.5 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-50">
                <input type="radio" name="deal" value="open" defaultChecked={freshDeal} className="mt-1 h-4 w-4 accent-violet-700" />
                <span><span className="block text-base font-medium text-slate-900">Their open deal</span><span className="block text-sm text-slate-500">{openDeal.title} · {openDeal.stage.name}</span></span></label>
            </fieldset>
          )}
          {canSeeSlots(perms, user.role.ownRecordsOnly) && <OpenSlotsPicker dateField="day" timeField="time" />}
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

      {type === "followup" && (() => {
        const defRep = fromAppt?.assignedToId ?? preCustomer?.assignedToId ?? user.id;
        const startDay = day > today ? day : addDays(today, 1);
        return (
          <form action={scheduleFollowUpAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="back" value={self} />
            {fromCustomer && <input type="hidden" name="from" value="customer" />}
            {sp.from === "leads" && <input type="hidden" name="from" value="leads" />}
            {sp.appt && <input type="hidden" name="appointmentId" value={sp.appt} />}
            <div className="space-y-1"><p className="text-sm font-medium text-slate-700">Client</p><CustomerField initial={asHit(preCustomer)} required /></div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-slate-700">How</legend>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(FOLLOW_UP_HOW) as (keyof typeof FOLLOW_UP_HOW)[]).map((h) => (
                  <label key={h} className="flex cursor-pointer select-none flex-col items-center gap-1 rounded-xl border border-slate-300 bg-white py-3 text-base font-medium text-slate-700 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-100 has-[:checked]:text-violet-900">
                    <input type="radio" name="how" value={h} defaultChecked={h === "call"} className="sr-only" />
                    <span className="text-2xl" aria-hidden>{FOLLOW_UP_ICON[h]}</span>{FOLLOW_UP_HOW[h]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="space-y-1"><p className="text-sm font-medium text-slate-700">Day</p><FollowUpDay today={today} initial={startDay} className={field} /></div>
            <div className="grid grid-cols-2 gap-3">
              <label className={lab}><span>Time</span><TimeSelect name="time" defaultValue="10:00" required className={field} /></label>
              {manager ? (
                <label className={lab}><span>For</span>
                  <select name="repId" defaultValue={defRep} className={field}>
                    <option value={user.id}>Me</option>
                    {pickableReps(reps, defRep).filter((r) => r.id !== user.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select></label>
              ) : <div className={lab}><span className="block">For</span><span className="block py-2.5 text-base text-slate-900">You</span></div>}
            </div>
            <label className={lab}><span>What about? <span className="font-normal text-slate-500">(optional)</span></span>
              <input name="note" placeholder="e.g. Check if they talked it over, send revised quote" className={field} /></label>
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">It goes on the Calendar and the client&apos;s page, and your phone gets a reminder 15 minutes before.</p>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">Schedule follow-up</button>
          </form>
        );
      })()}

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
            {!editing && canHostMeetings(user.role.key) && (
              <Link href={`/meetings/new?day=${day}`} className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-sm text-violet-950">
                <span aria-hidden className="text-xl">📹</span><span className="flex-1"><b>Meeting by video?</b> Set it up here instead, with a transcript and Onyx notes.</span><span aria-hidden>›</span>
              </Link>)}
            {whenFields(w, event?.allDay ?? false)}
            <label className={lab}><span>Where <span className="font-normal text-slate-500">(optional)</span></span><input name="location" defaultValue={event?.location ?? ""} placeholder="Office, address…" className={field} /></label>
            {peoplePicker(event?.people.map((p) => p.id) ?? [], "leave empty for the whole team")}
            <label className={lab}><span>Notes</span><textarea name="notes" rows={3} defaultValue={event?.notes ?? ""} className={field} /></label>
            <p className="text-xs text-slate-500">Booking a home show or booth for the events team? Use <Link href="/events" className="text-violet-700 hover:underline">Events</Link> so ambassadors can sign up.</p>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">{editing ? "Save event" : "Add event"}</button>
          </form>
        );
      })()}

      {type === "timeoff" && (() => {
        const w = off ? formWhen(off) : { day, endDay: day, start: "09:00", end: "12:00" };
        return (
          <form action={saveTimeOffAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="back" value={self} /><input type="hidden" name="id" value={id} />
            {manager ? (
              <label className={lab}><span>Who&apos;s off</span>
                <select name="userId" defaultValue={off?.userId ?? user.id} className={field}>{team.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === user.id ? " (me)" : ""}</option>)}</select></label>
            ) : <input type="hidden" name="userId" value={user.id} />}
            <TimeOffWhen {...w} allDay={off?.allDay ?? true} today={today} series={editing ? offSeries : undefined} />
            <label className={lab}><span>Reason <span className="font-normal text-slate-500">(optional)</span></span><input name="reason" defaultValue={off?.reason ?? ""} placeholder="Vacation, doctor, family…" className={field} /></label>
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">A sales rep&apos;s time off takes their spot out of Open slots and online booking, and they can&apos;t be given appointments while they&apos;re off.</p>
            <button className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">{editing ? "Save time off" : "Book time off"}</button>
          </form>
        );
      })()}
    </div>
  );
}
