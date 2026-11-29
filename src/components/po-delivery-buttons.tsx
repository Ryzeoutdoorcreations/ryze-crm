"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDeliveryAction } from "@/app/(app)/purchase-orders/actions";

/** Quick delivery buttons on a job's purchase order row: Delivered, Will call, Short / damaged. */
export function PoDeliveryButtons({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [short, setShort] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const go = (s: "received" | "will_call" | "issue") => start(async () => {
    setError("");
    const r = await setDeliveryAction(id, s, note);
    if (r.error) setError(r.error); else { setShort(false); router.refresh(); }
  });
  const b = "rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 -mt-1">
      <button type="button" disabled={busy} onClick={() => go("received")} className={`${b} border-green-300 bg-green-50 text-green-800`}>✓ Delivered</button>
      <button type="button" disabled={busy} onClick={() => go("will_call")} className={`${b} border-teal-300 bg-teal-50 text-teal-800`}>Ready for will call</button>
      {!short && <button type="button" disabled={busy} onClick={() => setShort(true)} className={`${b} border-red-200 bg-white text-red-700`}>{status === "issue" ? "Update what's short" : "Short / damaged"}</button>}
      {short && (
        <span className="flex w-full gap-1.5">
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What's short or damaged?" className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-base sm:text-sm" />
          <button type="button" disabled={busy || !note.trim()} onClick={() => go("issue")} className="rounded-md bg-red-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">Save</button>
        </span>
      )}
      {error && <span className="w-full text-xs text-red-700">{error}</span>}
    </div>
  );
}
