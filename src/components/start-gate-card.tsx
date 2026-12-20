"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";
import { getPos } from "@/components/events/locate";

/** The full-screen "Start the appointment to open the drawing" card (see start-gate.tsx). No way past it except Start or Back. */
export function StartGateCard({ appointmentId, customer, customerId, booked, tool, what }: { appointmentId: string; customer: string; customerId: string;
  booked: string; tool: "drawing" | "quote" | "design"; what: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "locating" | "saving">("");
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false);
  if (gone) return null;

  const start = async () => {
    setError(""); setBusy("locating");
    const pos = await getPos(6000, 50);
    setBusy("saving");
    const r = await saveOrQueue("appt_start", { appointmentId, via: tool, ...(pos ? { lat: pos.lat, lng: pos.lng } : {}) }, `${customer}: started appointment`, `start:${appointmentId}`);
    setBusy("");
    if (r.status === "error") { setError(r.error); return; }
    setGone(true);
    if (r.status === "sent") router.refresh();
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" aria-labelledby="start-gate-title">
      <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        <p className="text-sm font-medium text-green-700">▶ Start appointment</p>
        <h2 id="start-gate-title" className="text-xl font-bold text-slate-900">Start {customer}&apos;s appointment to open {what}</h2>
        <p className="text-base text-slate-600">Booked for {booked}. Opening {what} starts the appointment now. Your time and location are saved for your manager.</p>
        <button type="button" disabled={!!busy} onClick={start}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3.5 text-lg font-semibold text-white shadow-sm active:bg-green-800 disabled:opacity-60">
          <span aria-hidden>▶</span>{busy === "locating" ? "Finding you…" : busy === "saving" ? "Saving…" : `Start and open ${what.replace(/^the /, "")}`}</button>
        <a href={`/customers/${customerId}?appt=${appointmentId}`} className="block rounded-lg border border-slate-300 bg-white px-4 py-3 text-center text-base text-slate-700">Back to the customer</a>
        <p className="text-xs text-slate-500">Tip: tap Start when you pull up (from the phone alert, home screen or Calendar) so your time is when you got there.</p>
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      </div>
    </div>
  );
}
