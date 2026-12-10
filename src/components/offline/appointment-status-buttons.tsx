"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";
import { useOutbox } from "@/components/offline/offline-status";

export type StatusButton = { status: string; label: string; className: string };

/**
 * Confirm / Ran / No-show / Cancel on an appointment. With no signal the tap saves on the phone and uploads later;
 * until then the buttons show what's waiting.
 */
export function AppointmentStatusButtons({ appointmentId, customer, buttons, done }: { appointmentId: string; customer: string; buttons: StatusButton[];
  /** words for a status once it's set, e.g. { ran: "Ran" } */ done: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const queued = useOutbox().find((i) => i.kind === "appt_status" && i.payload.appointmentId === appointmentId);

  const set = async (status: string) => {
    setBusy(status); setError("");
    // Marking Ran means the rep is done: the "How did it go?" pop-up comes up right away, even before the booked end time.
    if (status === "ran") try { sessionStorage.setItem(`ran-now:${appointmentId}`, "1"); } catch {}
    const r = await saveOrQueue("appt_status", { appointmentId, status }, `${customer}: marked ${done[status] ?? status}`, `appt:${appointmentId}`);
    setBusy(null);
    if (r.status === "error") setError(r.error);
    else if (r.status === "sent") router.refresh();
  };

  if (queued) return (
    <span className={`rounded-md border px-2.5 py-1 text-xs ${queued.failed ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      {queued.failed ? "⚠" : "⬆"} {done[String(queued.payload.status)] ?? String(queued.payload.status)} · {queued.failed ? `didn't upload: ${queued.failed}` : "waiting to upload"}</span>
  );
  return (
    <>
      {buttons.map((b) => (
        <button key={b.status} type="button" disabled={!!busy} onClick={() => set(b.status)} className={`${b.className} disabled:opacity-60`}>
          {busy === b.status ? "Saving…" : b.label}</button>
      ))}
      {error && <span className="basis-full text-xs text-red-700">{error}</span>}
    </>
  );
}
