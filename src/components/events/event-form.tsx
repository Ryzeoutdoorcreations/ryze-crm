import type { Event, EventContact } from "@prisma/client";
import { phone } from "@/lib/format";
import { AddressFields } from "@/components/address-fields";
import { EVENT_STATUS } from "@/lib/events";
import { PortalSubmit } from "@/components/portal-submit";
import { EventWhen } from "@/components/events/event-when";
import { saveEventAction } from "@/app/(app)/events/actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";
const label = "block text-sm font-medium text-slate-700";

/** Add or edit an event. New events can take their first contact right here. */
export function EventForm({ event, copy, lookup, radiusFeet, today, later = 0 }: { event?: Event | null; copy?: (Event & { contacts: EventContact[] }) | null; lookup: boolean; radiusFeet: number; today: string;
  /** Editing one date of a repeating event: how many upcoming dates come after it. */
  later?: number }) {
  // Editing: `event`. Booking a repeat: `copy` fills in everything but the days.
  const e = event;
  const src = e ?? copy ?? null;
  return (
    <form action={saveEventAction} className="space-y-4">
      {e && <input type="hidden" name="id" value={e.id} />}
      {copy && <input type="hidden" name="copyFrom" value={copy.id} />}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className={label}>Event name<input name="name" required defaultValue={src?.name} placeholder="e.g. Maricopa County Home Show" className={input} /></label>
        {!e && <EventWhen key={copy?.id ?? "new"} today={today} cost={src?.cost != null ? String(src.cost) : ""} />}
        <div className="grid grid-cols-2 gap-3">
          {e && <>
            <label className={label}>First day<input type="date" name="startDay" required defaultValue={e.startDay} className={input} /></label>
            <label className={label}>Last day<input type="date" name="endDay" defaultValue={e.endDay} className={input} /></label>
          </>}
          <label className={label}>Opens<input type="time" name="opensAt" required defaultValue={src?.opensAt ?? "09:00"} className={input} /></label>
          <label className={label}>Closes<input type="time" name="closesAt" required defaultValue={src?.closesAt ?? "17:00"} className={input} /></label>
        </div>
        <p className="text-xs text-slate-500">Anyone still clocked in after closing is clocked out automatically.</p>
        <label className={label}>Status
          <select name="status" defaultValue={e?.status ?? "planned"} className={input}>
            {Object.entries(EVENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Where</h2>
        <label className={label}>Venue<input name="venue" defaultValue={src?.venue ?? ""} placeholder="e.g. State Farm Stadium, Lot C" className={input} /></label>
        <div className="space-y-2"><span className={label}>Address</span><AddressFields lookup={lookup} initial={src ? { street: src.street, city: src.city, zip: src.zip } : undefined} /></div>
        <label className={label}>Auto clock-out distance (feet)
          <input type="number" name="radiusFeet" min={200} max={10000} step={100} defaultValue={src?.radiusFeet ?? radiusFeet} className={input} /></label>
        <p className="text-xs text-slate-500">Someone who goes farther than this from the booth is clocked out. 1,000 ft is about a 4 minute walk; use more for big fairgrounds.</p>
      </section>

      {copy && copy.contacts.length > 0 && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Contacts</h2>
          <p className="text-xs text-slate-500">These are copied to the new event. You can change them after saving.</p>
          <ul className="divide-y divide-slate-100 text-sm">{copy.contacts.map((c) => (
            <li key={c.id} className="py-1.5"><b className="font-medium text-slate-900">{c.name}</b>{c.role ? ` · ${c.role}` : ""}{c.phone ? ` · ${phone(c.phone)}` : ""}{c.email ? ` · ${c.email}` : ""}</li>))}</ul>
        </section>
      )}
      {!e && !copy?.contacts.length && (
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
        {e && <label className={label}>Booth or entry cost ($)<input name="cost" inputMode="decimal" defaultValue={src?.cost != null ? String(src.cost) : ""} placeholder="Used for cost per lead" className={input} /></label>}
        <label className={label}>Notes for the team<textarea name="notes" rows={3} defaultValue={src?.notes ?? ""} placeholder="Booth number, load-in time, parking, what to bring…" className={input} /></label>
      </section>
      {later > 0 && (
        <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-base text-slate-800 sm:text-sm">
          <legend className="sr-only">Which dates to change</legend>
          <p className="font-semibold text-slate-900">This event repeats. Change…</p>
          <label className="flex items-center gap-2.5 py-1"><input type="radio" name="scope" value="one" defaultChecked className="h-5 w-5 accent-violet-700" />Just this date</label>
          <label className="flex items-center gap-2.5 py-1"><input type="radio" name="scope" value="following" className="h-5 w-5 accent-violet-700" />This date and the {later} after it</label>
          <p className="text-xs text-slate-500">Later dates get only what you changed here, and keep their own day.</p>
        </fieldset>
      )}
      <PortalSubmit busy="Saving…" className="w-full rounded-xl bg-violet-700 py-3.5 text-base font-semibold text-white active:bg-violet-800">{e ? "Save event" : "Add event"}</PortalSubmit>
    </form>
  );
}
