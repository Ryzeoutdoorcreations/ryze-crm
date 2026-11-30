"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pingAction } from "@/app/(app)/events/actions";

const EVERY_MS = 60_000;

/**
 * While someone is on the clock at an event with a geofence, this watches the phone's location on every screen of the app
 * and tells the server about once a minute. The server clocks them out when they've left.
 * A web app can only do this while it's open: when the phone is locked or RyzeOS is closed, the phone stops reporting,
 * so the server also clocks people out at the event's closing time, and checks again as soon as the app is opened.
 */
export function EventGeofence({ entryId }: { entryId: string | null }) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const last = useRef(0), busy = useRef(false), done = useRef(false);

  useEffect(() => {
    if (!entryId || !navigator.geolocation) return;
    done.current = false;
    const send = async (p: GeolocationPosition, force = false) => {
      if (done.current || busy.current || (!force && Date.now() - last.current < EVERY_MS)) return;
      busy.current = true; last.current = Date.now();
      try {
        const r = await pingAction(entryId, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        if (r.clockedOut) { done.current = true; if (r.why) setNotice(r.why); router.refresh(); }
      } catch { /* offline: try again on the next reading */ } finally { busy.current = false; }
    };
    const watch = navigator.geolocation.watchPosition((p) => send(p), () => {}, { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 });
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
