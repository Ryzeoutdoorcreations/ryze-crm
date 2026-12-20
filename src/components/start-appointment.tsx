"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";
import { useOutbox } from "@/components/offline/offline-status";
import { getPos } from "@/components/events/locate";
import type { StartVia } from "@/lib/appointment-start";

/**
 * "Start appointment" for the rep at the house (David 2026-12-16). One tap, then "Yes, I'm here": the time (and where the
 * phone is) is saved once so managers can see if they were on time. With no signal it saves on the phone and uploads later.
 */
export function StartAppointment({ appointmentId, customer, booked, via = "button", open = false, then }: { appointmentId: string; customer: string; /** "6:00 PM" */ booked: string;
  /** Where they tapped it (saved with the start) */ via?: StartVia; /** Skip the first button and go straight to "Are you at the house?" */ open?: boolean;
  /** Page to go to once it's started (e.g. the customer) */ then?: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState(open);
  const [busy, setBusy] = useState<"" | "locating" | "saving">("");
  const [error, setError] = useState("");
  const queued = useOutbox().find((i) => i.kind === "appt_start" && i.payload.appointmentId === appointmentId);

  const start = async () => {
    setError(""); setBusy("locating");
    // A quick location fix (shorter than clock-in's): the time matters most, so don't keep them waiting at the door.
    const pos = await getPos(6000, 50);
    setBusy("saving");
    const r = await saveOrQueue("appt_start", { appointmentId, via, ...(pos ? { lat: pos.lat, lng: pos.lng } : {}) }, `${customer}: started appointment`, `start:${appointmentId}`);
    setBusy("");
    if (r.status === "error") { setError(r.error); return; }
    setAsk(false);
    if (then) router.replace(then);
    else if (r.status === "sent") router.refresh();
  };

  if (queued) return (
    <p className={`rounded-lg border px-3 py-2.5 text-base ${queued.failed ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      {queued.failed ? `⚠ Start didn't upload: ${queued.failed}` : `▶ Started ${new Date(queued.createdAt).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })} · waiting for signal to upload`}</p>
  );

  return (
    <div className="space-y-2">
      {!ask ? (
        <button type="button" onClick={() => { setAsk(true); setError(""); }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3.5 text-lg font-semibold text-white shadow-sm hover:bg-green-700 active:bg-green-800">
          <span aria-hidden>▶</span>Start appointment</button>
      ) : (
        <div className="rounded-lg border-2 border-green-300 bg-green-50 p-3 space-y-2">
          <p className="text-base font-semibold text-slate-900">Are you at the house and starting now?</p>
          <p className="text-sm text-slate-600">Booked for {booked}. The time is saved for your manager and can&apos;t be changed after.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={!!busy} onClick={start}
              className="rounded-lg bg-green-600 px-3 py-3.5 text-base font-semibold text-white shadow-sm active:bg-green-800 disabled:opacity-60">
              {busy === "locating" ? "Finding you…" : busy === "saving" ? "Saving…" : "Yes, start now"}</button>
            {open && then ? <a href={then} className="rounded-lg border border-slate-300 bg-white px-3 py-3.5 text-center text-base text-slate-700">Not yet</a> : (
              <button type="button" disabled={!!busy} onClick={() => setAsk(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-3.5 text-base text-slate-700">Not yet</button>)}
          </div>
        </div>
      )}
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
