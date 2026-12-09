import { db } from "@/lib/db";
import { bookingAlertConfig } from "@/lib/booking-alerts";
import { saveBookingAlerts, testBookingAlert } from "./actions";

/** Settings › Automations: who hears when a new appointment is booked (src/lib/booking-alerts.ts). */
export async function BookingAlertsSection({ canEdit }: { canEdit: boolean }) {
  const [cfg, roles, users] = await Promise.all([
    bookingAlertConfig(),
    db.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true } }),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
  ]);
  const chip = (name: string, value: string, on: boolean, label: string) => (
    <label key={`${name}-${value}`} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5 text-sm text-slate-800">
      <input type="checkbox" name={name} value={value} defaultChecked={on} className="h-5 w-5 shrink-0" />{label}</label>
  );
  return (
    <section id="booking-alerts" className="scroll-mt-20 space-y-3">
      <h2 className="pt-2 text-lg font-semibold text-slate-900">New booking alerts</h2>
      <p className="text-sm text-slate-600">A 🔔 and phone alert when someone books a new sales appointment, with the customer, time, city, lead source, rep and who booked it.
        The person who booked it isn&apos;t alerted, and test customers are skipped. Online bookings from the website already alert the office and managers.</p>
      <form action={saveBookingAlerts} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <fieldset disabled={!canEdit} className="space-y-3 min-w-0">
          <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name="on" defaultChecked={cfg.on} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">Every new booking</b><span className="block text-sm text-slate-600">Goes to these roles:</span></span></label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{roles.map((r) => chip("roles", r.key, cfg.roles.includes(r.key), r.name))}</div>
          <label className="flex items-start gap-2 pt-2 text-slate-900"><input type="checkbox" name="onEvent" defaultChecked={cfg.onEvent} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">Bookings from the events team</b><span className="block text-sm text-slate-600">Booked at an event or by a brand ambassador. Also goes to these roles and people:</span></span></label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{roles.map((r) => chip("eventRoles", r.key, cfg.eventRoles.includes(r.key), r.name))}</div>
          <p className="text-sm font-medium text-slate-900">People</p>
          <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">{users.map((u) => chip("eventPeople", u.id, cfg.eventPeople.includes(u.id), `${u.name} · ${u.role.name}`))}</div>
        </fieldset>
        {canEdit && <div className="flex flex-wrap gap-2">
          <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
          <button formAction={testBookingAlert} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700">Send me a test</button>
        </div>}
      </form>
    </section>
  );
}
