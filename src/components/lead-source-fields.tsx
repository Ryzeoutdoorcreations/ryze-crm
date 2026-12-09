"use client";
import { useState } from "react";

type Opt = { id: string; name: string };

/**
 * Lead source picker for the Book New Lead form. When the source is Events, it also asks which event and which
 * brand ambassador booked the lead, so the ambassador gets the ran / sold bonus (David, 2026-11-30).
 * An optional 2nd ambassador covers two who teamed up: both get credit and split the bonus 50/50 (David, 2026-12-09).
 */
export function LeadSourceFields({ sources, events, ambassadors, partners, className, defaultSource = "", defaultWorkerId = "", defaultEventId = "", addEventDay }:
  { sources: Opt[]; events: Opt[]; ambassadors: Opt[]; /** Who can be the 2nd ambassador (the whole team, even when `ambassadors` is just "me") */ partners?: Opt[]; className: string; defaultSource?: string; defaultWorkerId?: string; defaultEventId?: string;
    /** Today (Arizona), to offer "+ Add an event" in the event list (Ron, 2026-12-09). Left out = no add option. */ addEventDay?: string }) {
  const [source, setSource] = useState(defaultSource);
  const [eventId, setEventId] = useState(defaultEventId);
  const isEvent = /event/i.test(source);
  const adding = !!addEventDay && eventId === "__new";
  return (
    <>
      <select name="source" required value={source} onChange={(e) => setSource(e.target.value)} className={className}>
        <option value="" disabled>Lead source…</option>
        {sources.map((s) => <option key={s.id}>{s.name}</option>)}
      </select>
      {isEvent ? (
        <>
          <select name="eventId" value={eventId} onChange={(e) => setEventId(e.target.value)} className={className} aria-label="Event">
            <option value="">Which event? (optional)</option>
            {addEventDay && <option value="__new">+ Add an event that isn&apos;t listed…</option>}
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          {adding && (
            <div className="col-span-full grid grid-cols-1 gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3 sm:grid-cols-3 [&>*]:min-w-0">
              <p className="text-sm font-medium text-violet-900 sm:col-span-3">New event (it&apos;s added to the Events page when you save the lead)</p>
              <input name="newEventName" required placeholder="Event name, e.g. Gilbert Farmers Market" autoComplete="off" className={className} />
              <label className="flex items-center gap-2 text-sm text-slate-700">Day
                <input name="newEventDay" type="date" defaultValue={addEventDay} max={addEventDay} required className={`${className} min-w-0 flex-1`} /></label>
              <input name="newEventWhere" placeholder="Where? (venue or address, optional)" autoComplete="off" className={className} />
            </div>
          )}
          <select name="workerId" defaultValue={ambassadors.some((a) => a.id === defaultWorkerId) ? defaultWorkerId : ""} className={className} aria-label="Brand ambassador">
            <option value="">{ambassadors.length ? "Brand ambassador who booked it…" : "No brand ambassadors yet (add them in Events › Team)"}</option>
            {ambassadors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {(partners ?? ambassadors).length > 1 && (
            <select name="workerId2" defaultValue="" className={className} aria-label="Second brand ambassador">
              <option value="">Teamed up? 2nd ambassador (split bonus)…</option>
              {(partners ?? ambassadors).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </>
      ) : (
        <input name="campaign" placeholder="Campaign (optional)" className={className} />
      )}
    </>
  );
}
