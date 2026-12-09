"use client";
import { useState } from "react";

type Opt = { id: string; name: string };

/**
 * Lead source picker for the Book New Lead form. When the source is Events, it also asks which event and which
 * brand ambassador booked the lead, so the ambassador gets the ran / sold bonus (David, 2026-11-30).
 * An optional 2nd ambassador covers two who teamed up: both get credit and split the bonus 50/50 (David, 2026-12-09).
 */
export function LeadSourceFields({ sources, events, ambassadors, partners, className, defaultSource = "", defaultWorkerId = "", defaultEventId = "" }:
  { sources: Opt[]; events: Opt[]; ambassadors: Opt[]; /** Who can be the 2nd ambassador (the whole team, even when `ambassadors` is just "me") */ partners?: Opt[]; className: string; defaultSource?: string; defaultWorkerId?: string; defaultEventId?: string }) {
  const [source, setSource] = useState(defaultSource);
  const isEvent = /event/i.test(source);
  return (
    <>
      <select name="source" required value={source} onChange={(e) => setSource(e.target.value)} className={className}>
        <option value="" disabled>Lead source…</option>
        {sources.map((s) => <option key={s.id}>{s.name}</option>)}
      </select>
      {isEvent ? (
        <>
          <select name="eventId" defaultValue={defaultEventId} className={className} aria-label="Event">
            <option value="">Which event? (optional)</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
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
