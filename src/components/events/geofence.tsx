"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clockPingPassAction, pingAction } from "@/app/(app)/events/actions";
import { ClockTracker, inApp } from "@/lib/native-app";

const EVERY_MS = 60_000;

/**
 * While someone is on the clock at an event with a geofence, this watches the phone's location on every screen of the app
 * and tells the server about once a minute. The server clocks them out when they've left.
 * In the RyzeOS iPhone/iPad app, native code does the watching, so it keeps working when the phone is locked.
 * In a browser it only works while the page is open: when the phone is locked, the phone stops reporting,
 * so the server also clocks people out at the event's closing time, and checks again as soon as the app is opened.
 */
export function EventGeofence({ entryId }: { entryId: string | null }) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const last = useRef(0), busy = useRef(false), done = useRef(false);

  // The App Store app: hand the job to the phone.
  useEffect(() => {
    if (!inApp()) return;
    if (!entryId) { void ClockTracker.stop().catch(() => {}); return; }
    let off = false;
    const sub = ClockTracker.addListener("clockedOut", (e) => { if (e.why) setNotice(e.why); router.refresh(); });
    void (async () => {
      const token = await clockPingPassAction(entryId).catch(() => null);
      if (off || !token) return;
      await ClockTracker.start({ url: `${location.origin}/api/public/clock-ping`, token, everySeconds: EVERY_MS / 1000 }).catch(() => {});
    })();
    return () => { off = true; void sub.then((s) => s.remove()); };
  }, [entryId, router]);

  // A browser or Home Screen web app.
  useEffect(() => {
    if (inApp() || !entryId || !navigator.geolocation) return;
    done.current = false;
    const send = async (p: GeolocationPosition, force = false) => {
      if (done.current || busy.current || (!force && Date.now() - last.current < EVERY_MS)) return;
      busy.current = true; last.current = Date.now();
      try {
        const r = await pingAction(entryId, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        if (r.clockedOut) { done.current = true; if (r.why) setNotice(r.why); router.refresh(); }
      } catch { /* offline: try again on the next reading */ } finally { busy.current = false; }
    };
    const watch = navigator.geolocation.watchPosition((p) => send(p), () => {}, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 60_000 });
    // Coming back to the app (unlocking the phone): check straight away.
    const wake = () => { if (document.visibilityState === "visible") navigator.geolocation.getCurrentPosition((p) => send(p, true), () => {}, { enableHighAccuracy: true, timeout: 20_000 }); };
    document.addEventListener("visibilitychange", wake);
    wake();
    return () => { navigator.geolocation.clearWatch(watch); document.removeEventListener("visibilitychange", wake); };
  }, [entryId, router]);

  if (!notice) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-50 mx-auto max-w-md rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg">
      {notice} <button type="button" onClick={() => setNotice(null)} className="ml-2 font-semibold underline">OK</button>
    </div>
  );
}
