"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";
import { useOutbox } from "@/components/offline/offline-status";

/**
 * Add a note to a customer or a job. With no signal it saves on the phone ("Waiting to upload") and goes up later,
 * and the waiting notes show here until then. `layout`: "row" (box + button side by side) or "stack".
 */
export function NoteForm({ kind, customerId, jobId, who, placeholder, layout = "row", button = "Save", rows = 2, className = "" }: {
  kind: "note" | "job_note"; customerId?: string; jobId?: string; who: string; placeholder: string;
  layout?: "row" | "stack"; button?: string; rows?: number; className?: string;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const waiting = useOutbox().filter((i) => i.kind === kind && (kind === "note" ? i.payload.customerId === customerId : i.payload.jobId === jobId));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true); setError("");
    const r = await saveOrQueue(kind, kind === "note" ? { customerId, body: text } : { jobId, body: text }, `${kind === "note" ? "Note" : "Job note"} for ${who}`);
    setBusy(false);
    if (r.status === "error") { setError(r.error); return; }
    setBody("");
    if (r.status === "sent") router.refresh();
  };

  return (
    <div className={layout === "row" ? "" : "space-y-2"}>
      <form onSubmit={submit} className={layout === "row" ? `flex gap-2 ${className}` : `space-y-2 ${className}`}>
        <textarea name="body" rows={rows} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} required
          className={layout === "row" ? "min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" : "w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"} />
        <button disabled={busy || !body.trim()} className={`${layout === "row" ? "self-end" : ""} rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50`}>
          {busy ? "Saving…" : button}</button>
      </form>
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
      {waiting.length > 0 && (
        <ul className="mt-2 space-y-1.5">{waiting.map((n) => (
          <li key={n.id} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
            <p className="whitespace-pre-wrap text-slate-800">{String(n.payload.body ?? "")}</p>
            <p className="mt-0.5 text-xs text-amber-800">{n.failed ? `⚠ Didn't upload: ${n.failed}` : "⬆ Saved on this phone · uploads when you have signal"}</p>
          </li>))}
        </ul>
      )}
    </div>
  );
}
