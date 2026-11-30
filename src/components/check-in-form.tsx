"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createCheckInAction } from "@/app/(app)/projects/actions";
import { uploadJobPhotos } from "@/components/job-photo-upload";

/** Crew daily check-in: a note on what got done, plus photos. */
export function CheckInForm({ jobId, compact }: { jobId: string; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!compact);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = async () => {
    setMsg(null); setStatus("Saving…");
    const r = await createCheckInAction(jobId, note);
    if (r.error || !r.id) { setStatus(""); setMsg({ error: r.error ?? "Didn't save." }); return; }
    let err = "";
    if (files.length) err = await uploadJobPhotos(files, { jobId, phase: "during", checkInId: r.id, onProgress: (n) => setStatus(`Uploading photo ${n} of ${files.length}…`) });
    setStatus(""); setNote(""); setFiles([]);
    if (input.current) input.current.value = "";
    setMsg(err ? { error: `Check-in saved, but ${err}` } : { ok: "Check-in sent. Thanks!" });
    router.refresh();
  };

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-violet-700 px-3 py-2 text-sm font-medium text-white">📝 Check in for today</button>;
  return (
    <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
      <p className="text-sm font-medium text-violet-900">Today&apos;s check-in</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What got done today? Anything the office should know?"
        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800">
          📷 {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"}` : "Add photos"}
          <input ref={input} type="file" accept="image/*" multiple className="sr-only" data-shrunk="1" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        </label>
        <button type="button" onClick={send} disabled={!!status || !note.trim()} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">Send check-in</button>
        {compact && !status && <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500">Cancel</button>}
        {status && <span className="text-sm text-slate-600">{status}</span>}
      </div>
      {msg?.ok && <p className="text-sm text-green-800">{msg.ok}</p>}
      {msg?.error && <p className="text-sm text-red-700">{msg.error}</p>}
    </div>
  );
}
