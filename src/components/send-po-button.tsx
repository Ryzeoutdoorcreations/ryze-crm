"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendPoAction } from "@/app/(app)/purchase-orders/actions";

/** Marks the PO sent and opens the Mail app with the order written out, addressed to the vendor. */
export function SendPoButton({ id, label, className }: { id: string; label: string; className?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const router = useRouter();
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" disabled={pending} className={className} onClick={() => start(async () => {
        setError(""); setNote("");
        const r = await sendPoAction(id);
        if (r.error) { setError(r.error); return; }
        if (r.moved) setNote("Every PO for this job is sent, so the job moved to Materials ordered.");
        router.refresh();
        if (r.mailto) window.location.href = r.mailto;
      })}>{pending ? "Opening Mail…" : label}</button>
      {error && <span className="text-sm text-red-700">{error}</span>}
      {note && <span className="text-sm text-green-800">{note}</span>}
    </span>
  );
}
