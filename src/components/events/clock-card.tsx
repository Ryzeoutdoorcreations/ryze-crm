"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clockInAction, clockOutAction } from "@/app/(app)/events/actions";
import { getPos } from "./locate";

type Entry = { id: string; eventName: string; since: string; sinceLabel: string; fenced: boolean } | null;
type Ev = { id: string; name: string; hours: string; venue: string | null };

function elapsed(fromIso: string) {
  const m = Math.max(0, Math.floor((Date.now() - new Date(fromIso).getTime()) / 60_000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** The big clock in / clock out card for the events team. */
export function ClockCard({ entry, events, defaultEventId }: { entry: Entry; events: Ev[]; defaultEventId?: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [eventId, setEventId] = useState(defaultEventId && events.some((e) => e.id === defaultEventId) ? defaultEventId : events[0]?.id ?? "");
  const [sure, setSure] = useState(false);
  const [miles, setMiles] = useState("");
  const [, tick] = useState(0);
  useEffect(() => { if (!entry) return; const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, [entry]);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);

  const run = (fn: () => Promise<{ error?: string }>) => start(async () => {
    setError(null);
    const r = await fn();
    setStep(null);
    if (r.error) setError(r.error); else router.refresh();
  });

  if (entry) {
    return (
      <section className="rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-green-800"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-green-600" />On the clock</div>
        <p className="mt-1 text-lg font-semibold text-slate-900">{entry.eventName}</p>
        <p suppressHydrationWarning className="text-4xl font-bold tabular-nums text-slate-900">{elapsed(entry.since)}</p>
        <p className="text-sm text-slate-600">Since {entry.sinceLabel}</p>
        <p className="mt-2 text-xs text-slate-600">{entry.fenced
          ? "📍 If you leave the event, you'll be clocked out automatically. Your phone only checks while RyzeOS is open, so keep it open when you can. If you forget to clock out, you're clocked out at closing time."
          : "If you forget to clock out, you're clocked out at closing time."}</p>
        <label className="mt-3 block text-sm font-medium text-slate-700">Miles today, round trip (home → event → home)
          <input value={miles} onChange={(e) => setMiles(e.target.value)} inputMode="decimal" placeholder="e.g. 38" className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base" /></label>
        <p className="mt-1 text-xs text-slate-500">You can also add it later on My hours.</p>
        {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button type="button" disabled={pending}
          onClick={() => { if (!sure) return setSure(true); setSure(false); setStep("Clocking out…"); run(async () => clockOutAction(entry.id, await getPos(6000), miles)); }}
          className={`mt-3 w-full rounded-xl py-4 text-lg font-semibold text-white disabled:opacity-60 ${sure ? "bg-red-700" : "bg-slate-800 active:bg-slate-900"}`}>
          {step ?? (sure ? "Tap again to clock out" : "Clock out")}</button>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">Clock in</h2>
      {!events.length ? <p className="mt-1 text-sm text-slate-500">No events today, so there&apos;s nothing to clock in to.</p> : (
        <>
          {events.length > 1 ? (
            <label className="mt-2 block text-sm text-slate-600">Which event?
              <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base">
                {events.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.hours})</option>)}</select></label>
          ) : <p className="mt-1 text-slate-700"><b>{events[0].name}</b> <span className="text-slate-500">· {events[0].hours}{events[0].venue ? ` · ${events[0].venue}` : ""}</span></p>}
          <p className="mt-2 text-xs text-slate-500">Your phone will ask to use your location. Tap Allow: it checks you&apos;re at the event.</p>
          {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <button type="button" disabled={pending || !eventId}
            onClick={() => { setStep("Finding you…"); run(async () => { const pos = await getPos(); setStep("Clocking in…"); return clockInAction(eventId, pos); }); }}
            className="mt-3 w-full rounded-xl bg-green-600 py-4 text-lg font-semibold text-white active:bg-green-700 disabled:opacity-60">{step ?? "Clock in"}</button>
        </>
      )}
    </section>
  );
}
