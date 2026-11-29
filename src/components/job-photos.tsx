"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { uploadJobPhotos } from "@/components/job-photo-upload";
import { deleteJobPhotoAction } from "@/app/(app)/projects/actions";

export type JobPhotoView = { id: string; phase: string; caption: string | null; when: string; by: string | null; mine: boolean };
const PHASES = [["before", "Before"], ["during", "During"], ["after", "After"]] as const;

/** Before / During / After photos on a job: a grid, a full-screen viewer, and an Add photos button that opens the camera or library. */
export function JobPhotos({ jobId, photos, canAdd, canDeleteAll, defaultPhase = "during" }: { jobId: string; photos: JobPhotoView[]; canAdd: boolean; canDeleteAll: boolean; defaultPhase?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<string>("all");
  const [phase, setPhase] = useState(defaultPhase);
  const [open, setOpen] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const shown = tab === "all" ? photos : photos.filter((p) => p.phase === tab);
  const count = (k: string) => photos.filter((p) => p.phase === k).length;

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    setError(""); setStatus(`Uploading 0 of ${list.length}…`);
    const err = await uploadJobPhotos(list, { jobId, phase, onProgress: (n) => setStatus(`Uploading ${n} of ${list.length}…`) });
    setStatus(""); setError(err);
    if (file.current) file.current.value = "";
    setTab(phase);
    router.refresh();
  };
  const remove = async (id: string) => {
    const r = await deleteJobPhotoAction(id);
    if (r.error) setError(r.error); else { setOpen(null); router.refresh(); }
  };
  const cur = open !== null ? shown[open] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {[["all", "All"], ...PHASES].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-3 py-1 text-sm ${tab === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>
            {l} <span className="opacity-60">{k === "all" ? photos.length : count(k)}</span></button>))}
      </div>
      {shown.length ? (
        <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-1.5">
          {shown.map((p, i) => (
            <li key={p.id}><button type="button" onClick={() => setOpen(i)} className="relative block aspect-square w-full overflow-hidden rounded-lg bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/job-photos/${p.id}?thumb=1`} alt={p.caption ?? `${p.phase} photo`} loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute left-1 bottom-1 rounded bg-black/55 px-1.5 text-[10px] capitalize text-white">{p.phase}</span>
            </button></li>))}
        </ul>
      ) : <p className="text-sm text-slate-500">{tab === "all" ? "No photos yet." : `No ${tab} photos yet.`}</p>}
      {canAdd && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <span className="text-sm text-slate-600">Add</span>
          <div role="group" aria-label="Photo type" className="flex rounded-full bg-white border border-slate-200 p-0.5">
            {PHASES.map(([k, l]) => <button key={k} type="button" onClick={() => setPhase(k)} className={`rounded-full px-3 py-1 text-sm ${phase === k ? "bg-violet-700 text-white" : "text-slate-700"}`}>{l}</button>)}
          </div>
          <label className={`rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white ${status ? "opacity-60" : "cursor-pointer"}`}>
            📷 Add photos
            <input ref={file} type="file" accept="image/*" multiple className="sr-only" disabled={!!status} onChange={(e) => pick(e.target.files)} data-shrunk="1" />
          </label>
          {status && <span className="text-sm text-slate-600">{status}</span>}
        </div>
      )}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{error}</p>}

      {cur && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Photo">
          <div className="flex items-center gap-3 px-4 py-3 text-sm text-white">
            <span className="capitalize font-medium">{cur.phase}</span><span className="text-white/70">{cur.when}{cur.by ? ` · ${cur.by}` : ""}</span>
            <span className="ml-auto text-white/70">{open! + 1} / {shown.length}</span>
            <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-white/15">✕</button>
          </div>
          <div className="relative flex-1 min-h-0 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/job-photos/${cur.id}`} alt={cur.caption ?? "Job photo"} className="max-h-full max-w-full object-contain" />
            {open! > 0 && <button type="button" onClick={() => setOpen(open! - 1)} aria-label="Previous" className="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white">‹</button>}
            {open! < shown.length - 1 && <button type="button" onClick={() => setOpen(open! + 1)} aria-label="Next" className="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white">›</button>}
          </div>
          <div className="flex items-center gap-3 px-4 py-3 text-sm text-white pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {cur.caption && <span>{cur.caption}</span>}
            <a href={`/api/job-photos/${cur.id}`} target="_blank" rel="noreferrer" className="ml-auto underline text-white/80">Full size</a>
            {(canDeleteAll || cur.mine) && <button type="button" onClick={() => remove(cur.id)} className="rounded-md bg-red-600 px-3 py-1.5">Delete</button>}
          </div>
        </div>, document.body
      )}
    </div>
  );
}
