"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Tour, TourStep } from "@/lib/tutorials";
import { endTrainingAction, saveTrainingStepAction, startTrainingAction } from "@/app/(app)/training/actions";

export type CoachRun = { id: string; status: "assigned" | "active"; step: number; tour: string; customerId: string | null };
type Rect = { top: number; left: number; width: number; height: number };

const SNOOZE = "ryze_training_later";
const PAD = 6;

/** The first element matching the selector that is actually on screen (phone and desktop layouts each have copies). */
function visible(selector: string): HTMLElement | null {
  let list: NodeListOf<HTMLElement>;
  try { list = document.querySelectorAll<HTMLElement>(selector); } catch { return null; }
  for (const el of list) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

/** A step's spotlight. "nav:/x" is that screen's button; when it's tucked inside More, the More button comes first. */
function findTarget(target: string): { el: HTMLElement | null; viaMore: boolean } {
  if (!target.startsWith("nav:")) return { el: visible(target), viaMore: false };
  const el = visible(`[data-tour-nav="${target.slice(4)}"]`);
  if (el) return { el, viaMore: false };
  return { el: visible('[data-tour-nav="more"]'), viaMore: true };
}

const sameRect = (a: Rect | null, b: Rect | null) => !!a && !!b && Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

/**
 * Guided training on the real screens (David, 2026-12-03). A dimmed screen with a hole over the one thing to tap;
 * taps anywhere else are blocked, so people follow the steps in order. Every step can still be skipped, and the ✕
 * leaves the training (it can be picked up again from More › Ryze Academy).
 */
export function Coach({ run, tour }: { run: CoachRun | null; tour: Tour }) {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams().toString();
  const [status, setStatus] = useState(run?.status ?? null);
  const [idx, setIdx] = useState(Math.min(run?.step ?? 0, Math.max(tour.steps.length - 1, 0)));
  const [customerId, setCustomerId] = useState(run?.customerId ?? null);
  const [runId, setRunId] = useState(run?.id ?? null);
  const [snoozed, setSnoozed] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viaMore, setViaMore] = useState(false);
  const [ready, setReady] = useState(false);
  const [settled, setSettled] = useState(false);
  const [missing, setMissing] = useState(false);
  /** Hands-on steps: the card can be tucked into a small pill so it doesn't cover the drawing or a 3D builder. */
  const [tucked, setTucked] = useState(false);
  const elRef = useRef<HTMLElement | null>(null);
  const scrolled = useRef(-1);
  const advancing = useRef(false);

  // A new run from the server (assigned from Settings, or started from the Training screen).
  useEffect(() => {
    setStatus(run?.status ?? null); setRunId(run?.id ?? null); setCustomerId(run?.customerId ?? null);
    setIdx(Math.min(run?.step ?? 0, Math.max(tour.steps.length - 1, 0)));
  }, [run?.id, run?.status, run?.step, run?.customerId, tour.steps.length]);

  useEffect(() => {
    try { setSnoozed(Number(localStorage.getItem(SNOOZE) ?? 0) > Date.now()); } catch { setSnoozed(false); }
    setMounted(true);
  }, []);

  const step: TourStep | undefined = status === "active" ? tour.steps[idx] : undefined;
  const href = step?.href === "practice:customer" ? (customerId ? `/customers/${customerId}` : "/") : step?.href;
  const onPage = !step?.on || new RegExp(step.on).test(path);

  const finish = useCallback(async (how: "done" | "skipped") => {
    if (!runId) return;
    setBusy(true);
    try { await endTrainingAction(runId, how); } catch {}
    setStatus(null); setBusy(false);
    // The practice run's customer, quote and contract are gone now, so leave its screens for Training.
    if (tour.key === "practice") router.push("/academy?practiced=1");
    else router.refresh();
  }, [runId, router, tour.key]);

  const go = useCallback((n: number) => {
    if (!runId) return;
    advancing.current = false;
    if (n >= tour.steps.length) { void finish("done"); return; }
    setIdx(n); setRect(null); setReady(false); setMissing(false); setSettled(false); setTucked(false);
    void saveTrainingStepAction(runId, n).catch(() => {});
  }, [runId, tour.steps.length, finish]);

  // Give a tap a moment to load its page before saying "this step is on another screen".
  useEffect(() => {
    if (!step) return;
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 1500);
    return () => clearTimeout(t);
  }, [idx, path, step]);

  // Practice pages: switch the form into practice mode (?practice=1).
  useEffect(() => {
    if (!step || !onPage || !href?.includes("practice=1")) return;
    const want = new URL(href, location.origin);
    // A full load, so the form comes back filled in with the practice customer.
    if (want.pathname === path && !new URLSearchParams(search).has("practice")) location.replace(`${path}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(search)), practice: "1" })}`);
  }, [step, onPage, href, path, search]);

  // "url" steps move on when the page they land on matches.
  useEffect(() => {
    if (!step || step.advance !== "url" || !step.until) return;
    if (new RegExp(step.until).test(`${path}${search ? `?${search}` : ""}`)) go(idx + 1);
  }, [step, path, search, idx, go]);

  // Hands-on steps: once they start working on the page (a tap or a scroll outside the card), the card tucks into a pill.
  useEffect(() => {
    if (!step?.free || !onPage || tucked) return;
    const onDown = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-coach]')) setTucked(true); };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [step, onPage, tucked]);

  // "seen" steps move on once their selector shows up (the drawing has a pergola, the install is booked…).
  useEffect(() => {
    if (!step || step.advance !== "seen" || !step.until || !onPage) return;
    const t = setInterval(() => { if (!advancing.current && visible(step.until!)) { advancing.current = true; go(idx + 1); } }, 400);
    return () => clearInterval(t);
  }, [step, onPage, idx, go]);

  // Keep the spotlight on its target as the page scrolls, opens and loads.
  useEffect(() => {
    if (!step?.target || !onPage) { elRef.current = null; setRect(null); return; }
    const started = Date.now();
    const tick = () => {
      const { el, viaMore: more } = findTarget(step.target!);
      elRef.current = more ? null : el;
      setViaMore(more);
      if (!el) { setRect(null); setMissing(Date.now() - started > 3000); return; }
      setMissing(false);
      if (scrolled.current !== idx) {
        scrolled.current = idx;
        const r = el.getBoundingClientRect();
        if (r.top < 70 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      const r = el.getBoundingClientRect();
      const next = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
      setRect((prev) => (sameRect(prev, next) ? prev : next));
      if (step.watch) {
        const w = visible(step.watch) as HTMLInputElement | null;
        setReady(!!w?.value);
      }
    };
    tick();
    const t = setInterval(tick, 200);
    addEventListener("scroll", tick, true); addEventListener("resize", tick);
    return () => { clearInterval(t); removeEventListener("scroll", tick, true); removeEventListener("resize", tick); };
  }, [step, onPage, idx]);

  // "value" steps without a separate spotlight watch their own field.
  useEffect(() => {
    if (!step || step.advance !== "value" || step.target || !step.watch) return;
    const t = setInterval(() => setReady(!!(visible(step.watch!) as HTMLInputElement | null)?.value), 300);
    return () => clearInterval(t);
  }, [step]);

  // "tap" steps move on when the spotlighted thing is tapped (the tap still does its normal job).
  useEffect(() => {
    if (!step || step.advance !== "tap") return;
    const onClick = (e: MouseEvent) => {
      const el = elRef.current;
      if (!el || advancing.current || !el.contains(e.target as Node)) return;
      advancing.current = true;
      setTimeout(() => go(idx + 1), 0);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [step, idx, go]);

  if (!mounted || !status || !runId) return null;

  if (status === "assigned") {
    if (snoozed) return null;
    const later = () => { try { localStorage.setItem(SNOOZE, String(Date.now() + 12 * 3_600_000)); } catch {} setSnoozed(true); };
    const start = async () => {
      setBusy(true);
      try {
        const r = await startTrainingAction(tour.key);
        setRunId(r.id); setCustomerId(r.customerId); setIdx(0); setStatus("active");
      } finally { setBusy(false); }
    };
    return (
      <div className="fixed inset-0 z-[1400] flex items-end justify-center bg-slate-900/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label="Training">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 text-slate-900 shadow-2xl">
          <p className="text-4xl" aria-hidden>🎓</p>
          <h2 className="mt-2 text-2xl font-bold">Welcome to RyzeOS</h2>
          <p className="mt-2 text-slate-600">Before you dive in, take this {tour.minutes}-minute walkthrough, <b>{tour.name}</b>. It takes you through the real screens one tap at a time. {tour.blurb}</p>
          {tour.key !== "basics" && <p className="mt-2 text-sm text-slate-500">You&apos;ll practice on a practice customer, so nothing reaches a real customer.</p>}
          <button type="button" disabled={busy} onClick={start} className="mt-5 w-full rounded-xl bg-violet-700 py-3.5 text-lg font-semibold text-white disabled:opacity-60">{busy ? "Starting…" : "Start training"}</button>
          <button type="button" onClick={later} className="mt-2 w-full rounded-xl py-2.5 text-sm font-medium text-slate-600">Remind me later</button>
        </div>
      </div>
    );
  }

  if (!step) return null;
  const free = !!step.free;
  const away = !onPage;
  // On the Training screen itself (where they'd come to start over) the "on another screen" card stays out of the way.
  const showAway = away && settled && !path.startsWith("/training") && !path.startsWith("/academy");
  const hole = !away && rect;
  const total = tour.steps.length;
  // Card sits away from the spotlight: at the top when the target is in the lower half, otherwise at the bottom.
  const cardTop = !!hole && rect!.top + rect!.height / 2 > innerHeight / 2 && rect!.height < innerHeight * 0.6;
  const navLabel = step.target?.startsWith("nav:") ? tour.steps[idx].title : "";
  const hint = viaMore ? `Tap More, then ${navLabel}.` : step.advance === "tap" ? "Tap the highlighted button."
    : step.advance === "url" || step.advance === "seen" ? (free ? "This moves on by itself once it's done." : "Do this on the highlighted part of the screen.") : null;
  const block = "fixed z-[1400] bg-slate-900/60";

  return (
    <>
      {!away && free && hole && <div aria-hidden className="pointer-events-none fixed z-[1400] animate-pulse rounded-xl ring-4 ring-violet-400" style={rect!} />}
      {!away && !free && (hole ? (
        <>
          <div className={block} style={{ top: 0, left: 0, right: 0, height: Math.max(rect!.top, 0) }} />
          <div className={block} style={{ top: rect!.top + rect!.height, left: 0, right: 0, bottom: 0 }} />
          <div className={block} style={{ top: rect!.top, left: 0, width: Math.max(rect!.left, 0), height: rect!.height }} />
          <div className={block} style={{ top: rect!.top, left: rect!.left + rect!.width, right: 0, height: rect!.height }} />
          <div aria-hidden className="pointer-events-none fixed z-[1400] animate-pulse rounded-xl ring-4 ring-violet-400" style={rect!} />
        </>
      ) : !step.target ? <div className={`${block} inset-0`} /> : null)}

      {free && !away && tucked && (
        <button type="button" data-coach onClick={() => setTucked(false)} aria-label="Show the training step"
          className="fixed left-1/2 top-[calc(max(0.625rem,env(safe-area-inset-top))+3.25rem)] z-[1401] max-w-[calc(100vw-7rem)] -translate-x-1/2 truncate whitespace-nowrap rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white shadow-xl">
          🎓 {idx + 1} of {total} · {step.title} ▾</button>
      )}
      {(!away || showAway) && !(free && !away && tucked) && (
        <div role="dialog" aria-label="Training step" data-coach
          className={`fixed inset-x-3 z-[1401] mx-auto max-w-md rounded-2xl bg-white p-4 text-slate-900 shadow-2xl ring-1 ring-black/5 ${free && !away ? "top-[calc(max(0.625rem,env(safe-area-inset-top))+3.25rem)] md:inset-x-auto md:left-4 md:top-auto md:bottom-[calc(1rem+env(safe-area-inset-bottom))] md:w-[23rem]" : cardTop ? "top-[calc(max(0.625rem,env(safe-area-inset-top))+3.5rem)]" : hole || away ? "bottom-[calc(5rem+env(safe-area-inset-bottom))]" : "top-1/3"}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">🎓 Training · {idx + 1} of {total}</p>
            {free && !away && <button type="button" onClick={() => setTucked(true)} className="ml-auto rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">Hide ▴</button>}
            <details className="confirm-pop">
              <summary aria-label="Leave training" className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-slate-100 text-sm text-slate-600">✕</summary>
              <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
                <p className="font-semibold">Leave the training?</p>
                <p className="text-sm text-slate-600">You can start it again any time from More › Ryze Academy. Your practice customer is deleted.</p>
                <div className="flex gap-2">
                  <button type="button" onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")} className="flex-1 rounded-xl bg-violet-700 py-3 font-semibold text-white">Keep going</button>
                  <button type="button" disabled={busy} onClick={() => finish("skipped")} className="flex-1 rounded-xl border border-slate-300 py-3 font-medium text-slate-700">Leave for now</button>
                </div>
              </div>
            </details>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${((idx + 1) / total) * 100}%` }} /></div>
          <h2 className="mt-3 text-lg font-bold">{step.title}</h2>
          {showAway ? (
            <>
              <p className="mt-1 text-sm text-slate-600">This step is on another screen.</p>
              <div className="mt-3 flex items-center gap-2">
                {href && <button type="button" onClick={() => router.push(href)} className="flex-1 rounded-xl bg-violet-700 py-3 font-semibold text-white">Take me there</button>}
                <button type="button" onClick={() => go(idx + 1)} className="rounded-xl px-4 py-3 text-sm font-medium text-slate-600">Skip step</button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-[15px] leading-snug text-slate-700">{step.body}</p>
              {missing && !free && <p className="mt-2 text-sm text-amber-700">Can&apos;t find that on this screen. Scroll a little, <button type="button" onClick={() => location.reload()} className="font-semibold underline">reload the screen</button>, or skip this step.</p>}
              <div className="mt-3 flex items-center gap-2">
                {step.advance === "next" || step.advance === "value" ? (
                  <button type="button" disabled={step.advance === "value" && !ready} onClick={() => go(idx + 1)}
                    className="flex-1 rounded-xl bg-violet-700 py-3 font-semibold text-white disabled:bg-slate-300">
                    {idx === total - 1 ? "Finish" : step.advance === "value" && !ready ? "Fill this in first" : "Next"}</button>
                ) : <p className="flex-1 text-sm font-medium text-violet-800">👆 {hint}</p>}
                {idx < total - 1 && <button type="button" onClick={() => go(idx + 1)} className="rounded-xl px-3 py-3 text-sm font-medium text-slate-500">Skip step</button>}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
