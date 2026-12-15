"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendPoAction } from "@/app/(app)/purchase-orders/actions";

/** Emails the PO's PDF straight to the vendor from RyzeOS (no Mail app) and marks it sent. One email per tap. */
export function SendPoButton({ id, label, className }: { id: string; label: string; className?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const busy = useRef(false);
  const router = useRouter();
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" disabled={pending || !!note} className={className} onClick={() => {
        // A fast second tap lands before React re-renders the disabled button: ignore it here too.
        if (busy.current) return;
        busy.current = true;
        start(async () => {
          setError(""); setNote("");
          try {
            const r = await sendPoAction(id);
            if (r.error) { setError(r.error); return; }
            setNote(`Emailed to ${r.sentTo} with the PDF attached.${r.moved ? " Every PO for this job is sent, so the job moved to Materials ordered." : ""}`);
            router.refresh();
          } catch {
            setError("Couldn't send. Check your connection and try again.");
          } finally {
            busy.current = false;
          }
        });
      }}>{pending ? "Sending…" : note ? "Sent ✓" : label}</button>
      {error && <span className="text-sm text-red-700">{error}</span>}
      {note && <span className="text-sm text-green-800">{note}</span>}
    </span>
  );
}
