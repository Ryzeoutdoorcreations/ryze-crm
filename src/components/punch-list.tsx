"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addPunchItemAction, setPunchItemAction, signOffAction } from "@/app/(app)/projects/actions";
import { uploadJobPhotos } from "@/components/job-photo-upload";

export type PunchView = { id: string; text: string; by: string; when: string; done: boolean; doneLine: string | null; photoIds: string[] };
export type SignOffView = { id: string; name: string; when: string; note: string | null; by: string };

/** Walkthrough punch list (fix-it items with photos), then the customer signs on this phone or iPad. */
export function PunchList({ jobId, items, signOffs, canEdit, canDeleteAll, customerName }: { jobId: string; items: PunchView[]; signOffs: SignOffView[]; canEdit: boolean;
  canDeleteAll: boolean; customerName: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [signing, setSigning] = useState(false);
  const [ok, setOk] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const open = items.filter((i) => !i.done).length;

  const add = async () => {
    setError(""); setStatus("Saving…");
    const r = await addPunchItemAction(jobId, text);
    if (r.error || !r.id) { setStatus(""); setError(r.error ?? "Didn't save."); return; }
    if (files.length) { const e = await uploadJobPhotos(files, { jobId, phase: "punch", punchItemId: r.id }); if (e) setError(e); }
    setStatus(""); setText(""); setFiles([]);
    if (file.current) file.current.value = "";
    router.refresh();
  };
  const set = (id: string, v: boolean | "delete") => start(async () => {
    setError("");
    const r = await setPunchItemAction(id, v);
    if (r.error) setError(r.error);
    router.refresh();
  });

  return (
    <div className="space-y-3">
      {items.length ? (
        <ul className="divide-y divide-slate-100">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 py-2.5">
              <button type="button" disabled={!canEdit || busy} onClick={() => set(i.id, !i.done)} aria-pressed={i.done} aria-label={`${i.done ? "Reopen" : "Fixed"}: ${i.text}`}
                className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border-2 text-sm font-bold ${i.done ? "border-green-500 bg-green-500 text-white" : "border-slate-300 bg-white text-transparent"}`}>✓</button>
              <div className="min-w-0 flex-1 text-sm">
                <p className={i.done ? "text-slate-500 line-through" : "text-slate-900"}>{i.text}</p>
                <p className="text-xs text-slate-500">{i.done ? <span className="text-green-700">Fixed · {i.doneLine}</span> : `Added by ${i.by} · ${i.when}`}</p>
                {i.photoIds.length > 0 && <div className="mt-1.5 flex gap-1.5 overflow-x-auto">{i.photoIds.map((p) => (
                  <a key={p} href={`/api/job-photos/${p}`} target="_blank" rel="noreferrer" className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/job-photos/${p}?thumb=1`} alt="Punch item photo" loading="lazy" className="h-16 w-16 rounded-md object-cover bg-slate-100" /></a>))}</div>}
              </div>
              {canEdit && canDeleteAll && <button type="button" onClick={() => set(i.id, "delete")} disabled={busy} aria-label={`Delete ${i.text}`} className="px-1 text-slate-400 hover:text-red-600">✕</button>}
            </li>))}
        </ul>
      ) : <p className="text-sm text-slate-500">No punch items. Add anything that needs fixing during the walkthrough.</p>}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) add(); }} placeholder="e.g. Seam by the gate is lifting"
            className="min-w-0 flex-1 basis-56 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" />
          <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">📷{files.length ? ` ${files.length}` : ""}
            <input ref={file} type="file" accept="image/*" multiple className="sr-only" data-shrunk="1" onChange={(e) => setFiles([...(e.target.files ?? [])])} aria-label="Photo of the problem" /></label>
          <button type="button" onClick={add} disabled={!text.trim() || !!status} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Add item</button>
          {status && <span className="text-sm text-slate-600">{status}</span>}
        </div>
      )}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{error}</p>}
      {ok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-1.5 text-sm text-green-900">{ok}</p>}

      <div className="border-t border-slate-100 pt-3 space-y-2">
        {signOffs.map((so) => (
          <div key={so.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/job-signoff/${so.id}`} alt={`Signature of ${so.name}`} className="h-14 w-40 rounded bg-white object-contain" />
            <div className="text-sm"><p className="font-medium text-green-900">Signed off by {so.name}</p><p className="text-xs text-green-800">{so.when} · with {so.by}</p>
              {so.note && <p className="text-xs text-slate-700">{so.note}</p>}</div>
          </div>))}
        {canEdit && (!signOffs.length || open === 0) && (
          open ? <p className="text-sm text-slate-500">Finish the {open} open item{open === 1 ? "" : "s"}, then the customer can sign off.</p>
            : !signOffs.length && <button type="button" onClick={() => setSigning(true)} className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">✍️ Customer sign-off</button>
        )}
      </div>
      {signing && <SignaturePad jobId={jobId} defaultName={customerName} onClose={(msg) => { setSigning(false); if (msg) { setOk(msg); router.refresh(); } }} />}
    </div>
  );
}

/** Full-screen signature pad for the customer. */
export function SignaturePad({ jobId, defaultName, onClose }: { jobId: string; defaultName: string; onClose: (msg?: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [name, setName] = useState(defaultName);
  const [note, setNote] = useState("");
  const [drawn, setDrawn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const c = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    const size = () => { const r = c.getBoundingClientRect(); c.width = r.width * ratio; c.height = r.height * ratio; const g = c.getContext("2d")!;
      g.scale(ratio, ratio); g.lineWidth = 2.5; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#0f172a"; setDrawn(false); };
    size();
    let last: { x: number; y: number } | null = null;
    const pt = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => { e.preventDefault(); c.setPointerCapture(e.pointerId); last = pt(e); };
    const move = (e: PointerEvent) => { if (!last) return; e.preventDefault(); const p = pt(e), g = c.getContext("2d")!; g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p; setDrawn(true); };
    const up = () => { last = null; };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    window.addEventListener("resize", size);
    return () => { c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); window.removeEventListener("resize", size); };
  }, []);

  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setDrawn(false); };
  const save = async () => {
    setSaving(true); setError("");
    const blob = await new Promise<Blob | null>((r) => canvas.current!.toBlob(r, "image/png"));
    const fd = new FormData();
    fd.set("jobId", jobId); fd.set("name", name); fd.set("note", note);
    if (blob) fd.set("signature", new File([blob], "signature.png", { type: "image/png" }));
    const r = await signOffAction(fd);
    setSaving(false);
    if (r.error) { setError(r.error); return; }
    onClose(r.moved ? `Signed. Moved the job to ${r.moved}.` : "Signed. Thank you!");
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Customer sign-off">
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <p className="font-semibold text-slate-900">Customer sign-off</p>
        <button type="button" onClick={() => onClose()} className="ml-auto text-sm text-slate-600">Cancel</button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 max-w-3xl w-full mx-auto">
        <p className="text-sm text-slate-700">I&apos;ve walked through the finished project with the crew, and the work is complete to my satisfaction.</p>
        <label className="block text-xs text-slate-600">Customer name<input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-base" /></label>
        <div>
          <div className="flex items-baseline justify-between"><span className="text-xs text-slate-600">Sign here</span>
            <button type="button" onClick={clear} className="text-sm text-violet-700">Clear</button></div>
          <canvas ref={canvas} className="mt-1 h-52 sm:h-64 w-full touch-none rounded-lg border-2 border-dashed border-slate-300 bg-slate-50" aria-label="Signature box" />
        </div>
        <label className="block text-xs text-slate-600">Comments (optional)<input value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-base" /></label>
        {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{error}</p>}
      </div>
      <div className="border-t border-slate-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={save} disabled={!drawn || !name.trim() || saving} className="w-full max-w-3xl mx-auto block rounded-lg bg-violet-700 py-3 font-medium text-white disabled:opacity-40">
          {saving ? "Saving…" : "Sign off"}</button>
      </div>
    </div>, document.body);
}
