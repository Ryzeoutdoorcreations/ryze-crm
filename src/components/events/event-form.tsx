import type { Event } from "@prisma/client";
import { AddressFields } from "@/components/address-fields";
import { EVENT_STATUS } from "@/lib/events";
import { saveEventAction } from "@/app/(app)/events/actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";
const label = "block text-sm font-medium text-slate-700";

/** Add or edit an event. New events can take their first contact right here. */
export function EventForm({ event, lookup, radiusFeet, today }: { event?: Event | null; lookup: boolean; radiusFeet: number; today: string }) {
  const e = event;
  return (
    <form action={saveEventAction} className="space-y-4">
      {e && <input type="hidden" name="id" value={e.id} />}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className={label}>Event name<input name="name" required defaultValue={e?.name} placeholder="e.g. Maricopa County Home Show" className={input} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>First day<input type="date" name="startDay" required defaultValue={e?.startDay ?? today} className={input} /></label>
          <label className={label}>Last day<input type="date" name="endDay" defaultValue={e?.endDay ?? ""} className={input} /></label>
          <label className={label}>Opens<input type="time" name="opensAt" required defaultValue={e?.opensAt ?? "09:00"} className={input} /></label>
          <label className={label}>Closes<input type="time" name="closesAt" required defaultValue={e?.closesAt ?? "17:00"} className={input} /></label>
        </div>
        <p className="text-xs text-slate-500">One-day event? Leave the last day empty. Anyone still clocked in after closing is clocked out automatically.</p>
        <label className={label}>Status
          <select name="status" defaultValue={e?.status ?? "planned"} className={input}>
            {Object.entries(EVENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Where</h2>
        <label className={label}>Venue<input name="venue" defaultValue={e?.venue ?? ""} placeholder="e.g. State Farm Stadium, Lot C" className={input} /></label>
        <div className="space-y-2"><span className={label}>Address</span><AddressFields lookup={lookup} initial={e ? { street: e.street, city: e.city, zip: e.zip } : undefined} /></div>
        <label className={label}>Auto clock-out distance (feet)
          <input type="number" name="radiusFeet" min={200} max={10000} step={100} defaultValue={e?.radiusFeet ?? radiusFeet} className={input} /></label>
        <p className="text-xs text-slate-500">Someone who goes farther than this from the booth is clocked out. 1,000 ft is about a 4 minute walk; use more for big fairgrounds.</p>
      </section>

      {!e && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Main contact</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Name<input name="contactName" placeholder="Who to call" className={input} /></label>
            <label className={label}>Their role<input name="contactRole" placeholder="Organizer, venue manager…" className={input} /></label>
            <label className={label}>Phone<input name="contactPhone" inputMode="tel" className={input} /></label>
            <label className={label}>Email<input name="contactEmail" type="email" className={input} /></label>
          </div>
          <p className="text-xs text-slate-500">You can add more contacts after saving.</p>
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className={label}>Booth or entry cost ($)<input name="cost" inputMode="decimal" defaultValue={e?.cost != null ? String(e.cost) : ""} placeholder="Used for cost per lead" className={input} /></label>
        <label className={label}>Notes for the team<textarea name="notes" rows={3} defaultValue={e?.notes ?? ""} placeholder="Booth number, load-in time, parking, what to bring…" className={input} /></label>
      </section>
      <button className="w-full rounded-xl bg-violet-700 py-3.5 text-base font-semibold text-white active:bg-violet-800">{e ? "Save event" : "Add event"}</button>
    </form>
  );
}
