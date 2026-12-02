"use client";
import { useState, useTransition } from "react";
import { onMyWayAction } from "@/app/(app)/leads/actions";

const ETAS: [number, string][] = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"]];
type Result = { ok?: string; warn?: string; error?: string; needsConfirm?: string };

/**
 * "On my way" on today's appointment (David 2026-12-02): the rep taps it, picks how far away they are, and the customer
 * gets the "On my way" text / email from Settings > Customer messages. A second send asks first ("Send an update?").
 */
export function OnMyWay({ appointmentId, last, note }: { appointmentId: string; last?: string | null; note?: string | null }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ minutes: number; text: string } | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  const send = (minutes: number, again = false) => {
    setRes(null);
    start(async () => {
      const r = await onMyWayAction(appointmentId, minutes, again);
      if (r.needsConfirm) { setConfirm({ minutes, text: r.needsConfirm }); return; }
      setConfirm(null); setRes(r);
      setOpen(false);
    });
  };

  return (
    <div className="space-y-2">
      {res?.ok && <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">✓ {res.ok}</p>}
      {res?.warn && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{res.warn}</p>}
      {res?.error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{res.error}</p>}
      {!open && !confirm && (
        <button type="button" onClick={() => { setOpen(true); setRes(null); }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-3.5 text-lg font-semibold text-white shadow-sm hover:bg-sky-700 active:bg-sky-800">
          <span aria-hidden>🚗</span>{last ? "On my way (send update)" : "On my way"}</button>
      )}
      {open && !confirm && (
        <div className="rounded-lg border-2 border-sky-200 bg-sky-50 p-3 space-y-2">
          <p className="text-base font-semibold text-slate-900">How far away are you?</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ETAS.map(([m, label]) => (
              <button key={m} type="button" disabled={pending} onClick={() => send(m)}
                className="rounded-lg bg-sky-600 px-3 py-4 text-lg font-semibold text-white shadow-sm hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50">{label}</button>
            ))}
          </div>
          {pending && <p className="text-sm text-slate-600">Sending…</p>}
          {note && <p className="text-xs text-slate-600">{note}</p>}
          <button type="button" disabled={pending} onClick={() => setOpen(false)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-700">Cancel</button>
        </div>
      )}
      {confirm && (
        <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="text-base font-semibold text-amber-900">{confirm.text}</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => send(confirm.minutes, true)}
              className="rounded-lg bg-sky-600 px-3 py-3.5 text-base font-semibold text-white disabled:opacity-50">Yes, send ({ETAS.find(([m]) => m === confirm.minutes)?.[1]})</button>
            <button type="button" disabled={pending} onClick={() => { setConfirm(null); setOpen(false); }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-3.5 text-base text-slate-700">Don&apos;t send</button>
          </div>
        </div>
      )}
      {last && !open && !confirm && <p className="text-sm text-slate-600">🚗 {last}</p>}
    </div>
  );
}
