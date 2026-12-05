"use client";
import { useEffect, useState } from "react";

/**
 * Speed pass (2026-12-03): about 4 saves in 10 finished on the server in under a second, yet the screen kept showing
 * the old page until something else on screen changed (usually the top bar's 30-second badge check), so a save could
 * look like it took up to 30 seconds. It happened on every kind of save and on the code before this pass too.
 *
 * Cause: React parks a screen update that is waiting on the server and only retries it when told the data arrived;
 * that "arrived" signal sometimes goes missing inside Next.js's router. Any other screen update makes React retry the
 * parked one straight away. So for a few seconds after each tap, click, Enter, form submit or picked value (dropdowns
 * such as the job stage, checkboxes, photo pickers: launch sweep 2026-12-05), this nudges React with
 * a tiny update (it draws nothing), and a finished save shows within a fraction of a second.
 */
const NUDGES_MS = [150, 350, 600, 900, 1300, 1800, 2500, 3500, 5000, 7000, 10000, 15000];

export function TransitionNudge() {
  const [, setTick] = useState(0);
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const start = () => {
      timers.forEach(clearTimeout);
      timers = NUDGES_MS.map((ms) => setTimeout(() => setTick((n) => n + 1), ms));
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") start(); };
    document.addEventListener("click", start, true);
    document.addEventListener("submit", start, true);
    document.addEventListener("change", start, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("click", start, true);
      document.removeEventListener("submit", start, true);
      document.removeEventListener("change", start, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);
  return null;
}
