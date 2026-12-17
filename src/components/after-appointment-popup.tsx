"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NoSaleCheckin } from "./no-sale-checkin";
import { saveOrQueue } from "@/lib/offline/sync";
import { ModCallAsk, type ModPerson } from "./mod-call";
import { snoozeCheckinAction } from "@/app/(app)/leads/qualify-actions";

export type PopupItem = { id: string; ran: boolean; over: boolean; customerId: string; customer: string; when: string; price: number | null;
  /** Set once the rep used their one 30-minute reminder: when it runs out (ISO). */ snoozedUntil: string | null };
/** A deal the rep signed in the last few days without saying whether a MOD call closed it. */
export type ModItem = { opportunityId: string; customerId: string; customer: string; total: number | null };

/** "Remind me later" hides the pop-up for this long. The debrief allows it once per appointment (server-side); the MOD question any number of times. */
const SNOOZE_MS = 30 * 60_000;
/** Full-screen tools a rep may still be using in front of the customer: the pop-up waits until they leave them. */
const QUIET = [/^\/drawings\//, /^\/design\//, /^\/quotes\//];

const snoozedUntil = (id: string) => { try { return Number(localStorage.getItem(`checkin-snooze:${id}`) || 0); } catch { return 0; } };
const ranNow = (id: string) => { try { return sessionStorage.getItem(`ran-now:${id}`) === "1"; } catch { return false; } };

/**
 * "How did it go?" pop-up after the rep's sales appointment (David, 2026-12-09: it has to come up as soon as the rep is
 * done). It opens on any screen once the appointment's booked end time passes, or right away when the rep taps Ran.
 * Not marked yet: "Did it run?" first (Ran / No-show / still there). Then the same check-in as the customer page.
 */
export function AfterAppointmentPopup({ items, nextEndAt, tomorrow, mod = [], people = [] }: { items: PopupItem[]; nextEndAt: string | null; tomorrow: string;
  mod?: ModItem[]; people?: ModPerson[] }) {
  const router = useRouter();
  const path = usePathname();
  const [tick, setTick] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [saved, setSaved] = useState<{ customer: string; message: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);
  /** Snoozes tapped on this screen, before the page reloads with the saved one. */
  const [snoozed, setSnoozed] = useState<Record<string, number>>({});
  useEffect(() => setMounted(true), []);

  // Check again when the next appointment ends, and when the app comes back to the front (a phone that slept).
  useEffect(() => {
    const at = nextEndAt ? new Date(nextEndAt).getTime() : 0;
    const t = at ? window.setTimeout(() => router.refresh(), Math.max(1000, Math.min(at - Date.now() + 5000, 2 ** 31 - 1))) : 0;
    const wake = () => { if (document.visibilityState !== "visible") return; setTick((n) => n + 1); if (at && Date.now() >= at) router.refresh(); };
    document.addEventListener("visibilitychange", wake);
    const every = window.setInterval(() => setTick((n) => n + 1), 60_000); // snoozes run out
    return () => { window.clearTimeout(t); window.clearInterval(every); document.removeEventListener("visibilitychange", wake); };
  }, [nextEndAt, router]);

  const current = useMemo(() => {
    if (!mounted) return null;
    void tick;
    return items.find((a) => !hidden.includes(a.id) && (a.over || ranNow(a.id)) && Math.max(a.snoozedUntil ? Date.parse(a.snoozedUntil) : 0, snoozed[a.id] ?? 0) <= Date.now()) ?? null;
  }, [items, hidden, mounted, tick, snoozed]);

  if (saved) return (
    <Shell>
      <p className="text-xs font-semibold uppercase tracking-wide text-green-700">Check-in saved</p>
      <p className="mt-1 text-lg font-semibold text-slate-900">{saved.customer}</p>
      <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{saved.message}</p>
      <button type="button" autoFocus onClick={() => setSaved(null)} className="mt-4 w-full rounded-lg bg-violet-700 px-4 py-3 text-base font-semibold text-white">Done</button>
    </Shell>
  );
  if (QUIET.some((r) => r.test(path))) return null;
  // No check-in waiting: ask about a signed deal's MOD call instead.
  const modNext = !current && mounted ? mod.find((m) => !hidden.includes(`mod:${m.opportunityId}`) && snoozedUntil(`mod:${m.opportunityId}`) <= Date.now()) : null;
  if (!current && modNext) return (
    <Shell>
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-green-700">🎉 Signed</p>
          <p className="text-lg font-semibold text-slate-900">{modNext.customer}</p>
          {modNext.total != null && <p className="text-sm text-slate-600">Contract ${Math.round(modNext.total).toLocaleString("en-US")}</p>}
        </div>
        <ModCallAsk key={modNext.opportunityId} opportunityId={modNext.opportunityId} people={people}
          onDone={(message) => { setHidden((h) => [...h, `mod:${modNext.opportunityId}`]); setSaved({ customer: modNext.customer, message }); }} />
        <button type="button" onClick={() => { try { localStorage.setItem(`checkin-snooze:mod:${modNext.opportunityId}`, String(Date.now() + SNOOZE_MS)); } catch {} setHidden((h) => [...h, `mod:${modNext.opportunityId}`]); }}
          className="w-full rounded-lg px-4 py-2 text-sm text-slate-500 underline-offset-2 hover:underline">Remind me in 30 min</button>
      </div>
    </Shell>
  );
  if (!current) return null;

  // One 30-minute reminder per appointment (David 2026-12-16); after that the debrief has to be done to use RyzeOS.
  const canSnooze = !current.snoozedUntil && !snoozed[current.id];
  const later = async () => {
    setBusy("later"); setError("");
    const r = await snoozeCheckinAction(current.id).catch(() => ({ error: "No signal. Please finish the debrief or try again." }));
    setBusy("");
    if ("error" in r && r.error) { setError(r.error); return; }
    setSnoozed((x) => ({ ...x, [current.id]: Date.now() + SNOOZE_MS }));
  };
  const lockNote = <p className="text-center text-xs text-slate-500">You used your 30-minute reminder. Finish this to keep using RyzeOS.</p>;
  const mark = async (status: "ran" | "no_show") => {
    setBusy(status); setError("");
    const r = await saveOrQueue("appt_status", { appointmentId: current.id, status }, `${current.customer}: marked ${status === "ran" ? "Ran" : "No-show"}`, `appt:${current.id}`);
    setBusy("");
    if (r.status === "error") { setError(r.error); return; }
    try { sessionStorage.setItem(`ran-now:${current.id}`, "1"); } catch {}
    if (status === "no_show") setHidden((h) => [...h, current.id]);
    else setHidden((h) => h.filter((x) => x !== current.id));
    if (r.status === "sent") router.refresh();
  };
  // Just marked Ran here or on an appointment card (it may still be uploading with no signal): straight to the check-in.
  const ran = current.ran || ranNow(current.id);

  return (
    <Shell>
      {!ran ? (
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Appointment over</p>
            <p className="text-lg font-semibold text-slate-900">{current.customer}</p>
            <p className="text-sm text-slate-600">Sales appointment {current.when}. Did it run?</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" autoFocus disabled={!!busy} onClick={() => mark("ran")} className="rounded-lg bg-green-600 px-3 py-3 text-base font-semibold text-white disabled:opacity-60">{busy === "ran" ? "Saving…" : "✅ It ran"}</button>
            <button type="button" disabled={!!busy} onClick={() => mark("no_show")} className="rounded-lg bg-amber-500 px-3 py-3 text-base font-semibold text-white disabled:opacity-60">{busy === "no_show" ? "Saving…" : "No-show"}</button>
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          {canSnooze ? <button type="button" disabled={!!busy} onClick={later} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700">{busy === "later" ? "Saving…" : "Still there, remind me in 30 min (once)"}</button> : lockNote}
        </div>
      ) : (
        <div className="space-y-3">
          <NoSaleCheckin key={current.id} plain modPeople={people} appointmentId={current.id} title={current.customer} price={current.price} tomorrow={tomorrow} when={`Sales appointment ${current.when}`}
            onDone={(message) => { setHidden((h) => [...h, current.id]); setSaved({ customer: current.customer, message }); }} />
          {error && <p className="text-sm text-red-700">{error}</p>}
          {canSnooze ? <button type="button" disabled={!!busy} onClick={later} className="w-full rounded-lg px-4 py-2 text-sm text-slate-500 underline-offset-2 hover:underline">Remind me in 30 min (once)</button> : lockNote}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-label="How did it go?">
      <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:max-w-xl sm:rounded-2xl sm:pb-5">
        {children}
      </div>
    </div>
  );
}
