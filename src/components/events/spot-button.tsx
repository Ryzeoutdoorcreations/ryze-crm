"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setEventSpotAction } from "@/app/(app)/events/actions";
import { getPos } from "./locate";

/** At the venue: set the geofence to where the phone is now. */
export function SpotButton({ eventId, label = "Use my location here" }: { eventId: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  return (
    <div>
      <button type="button" disabled={pending} onClick={() => start(async () => {
        setMsg(null);
        const pos = await getPos();
        if (!pos) return setMsg({ error: "Your phone didn't share its location. Allow location for this site and try again." });
        const r = await setEventSpotAction(eventId, pos);
        if (r.error) setMsg(r); else { setMsg({ ok: "Saved. The geofence is now centred where you're standing." }); router.refresh(); }
      })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-violet-700 active:bg-slate-100 disabled:opacity-60">
        📍 {pending ? "Finding you…" : label}</button>
      {msg?.error && <p className="mt-1 text-sm text-red-700">{msg.error}</p>}
      {msg?.ok && <p className="mt-1 text-sm text-green-700">{msg.ok}</p>}
    </div>
  );
}
