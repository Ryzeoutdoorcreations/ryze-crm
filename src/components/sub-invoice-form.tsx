"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitSubInvoiceAction } from "@/app/(app)/crew/invoices/actions";
import { uploadPhotoNow } from "@/components/job-photo-upload";

type Line = { name: string; service: string | null; quantity: number; unit: string | null; rate: number; amount: number };
type Extra = { description: string; amount: string; photoIds: string[] };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const n = (v: string) => { const x = Number(v.replace(/[$,\s]/g, "")); return isFinite(x) ? x : 0; };
const input = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";

/** The sub's invoice for one job: their pay-tier lines (locked), extras with photos, their invoice # and a note. */
export function SubInvoiceForm({ jobId, customerId, lines, lineTotal, sheet, start }: {
  jobId: string; customerId: string; lines: Line[]; lineTotal: number; sheet: string | null;
  start?: { refNumber: string | null; note: string | null; extras: { description: string; amount: number; photoIds: string[] }[] } | null;
}) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [refNumber, setRef] = useState(start?.refNumber ?? "");
  const [note, setNote] = useState(start?.note ?? "");
  const [extras, setExtras] = useState<Extra[]>(start?.extras.map((e) => ({ ...e, amount: e.amount.toFixed(2) })) ?? []);
  const [uploading, setUploading] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const fileFor = useRef<number>(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const extraTotal = extras.reduce((t, e) => t + n(e.amount), 0);
  const total = lineTotal + extraTotal;
  const set = (i: number, p: Partial<Extra>) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const addPhotos = async (files: FileList | null) => {
    const i = fileFor.current;
    if (!files?.length) return;
    setUploading(i); setMsg(null);
    for (const f of Array.from(files).slice(0, 10)) {
      const r = await uploadPhotoNow(f, { customerId, jobId, tag: "during", caption: `Extra work: ${extras[i]?.description || "invoice"}`.slice(0, 300) });
      if (r.id) setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, photoIds: [...x.photoIds, r.id!] } : x)));
      else { setMsg({ error: r.error }); break; }
    }
    setUploading(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const send = () => go(async () => {
    setMsg(null);
    const r = await submitSubInvoiceAction({ jobId, refNumber, note, extras: extras.map((e) => ({ ...e, amount: n(e.amount) })) });
    setMsg(r);
    if (r.ok) router.refresh();
  });

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Your work{sheet ? <span className="ml-2 text-xs font-normal text-slate-500">{sheet}</span> : null}</h2>
        {lines.length ? (
          <ul className="divide-y divide-slate-100">{lines.map((l, i) => (
            <li key={i} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{l.service ?? l.name}</p>
                <p className="text-sm text-slate-500">{l.quantity.toLocaleString("en-US")} {l.unit ?? ""} × {usd(l.rate)}</p>
              </div>
              <p className="shrink-0 font-medium tabular-nums">{usd(l.amount)}</p>
            </li>))}
            <li className="flex justify-between px-4 py-3 text-sm font-semibold"><span>Pay from your rate sheet</span><span className="tabular-nums">{usd(lineTotal)}</span></li>
          </ul>
        ) : <p className="px-4 py-3 text-sm text-slate-600">Nothing on this job has a rate on your sheet yet. Add your work under Extras below, and the office will check it.</p>}
        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">These come from your rate sheet and the job&apos;s measurements. If a quantity looks wrong, say so in the note.</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 space-y-3">
        <div>
          <h2 className="font-semibold text-slate-900">Extras</h2>
          <p className="text-sm text-slate-500">Work that wasn&apos;t on the job (extra removal, a fix the office asked for…). Add a photo so it&apos;s approved faster.</p>
        </div>
        {extras.map((e, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="block text-xs text-slate-600">What did you do?
              <input value={e.description} onChange={(ev) => set(i, { description: ev.target.value })} placeholder="e.g. Removed 2 extra stumps" className={input} /></label>
            <div className="flex items-end gap-2">
              <label className="block flex-1 text-xs text-slate-600">Amount $
                <input inputMode="decimal" value={e.amount} onChange={(ev) => set(i, { amount: ev.target.value })} placeholder="0.00" className={input} /></label>
              <button type="button" onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-600">Remove</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {e.photoIds.map((id) => (
                <span key={id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/job-photos/${id}?thumb=1`} alt="" className="h-16 w-16 rounded-md object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => set(i, { photoIds: e.photoIds.filter((x) => x !== id) })}
                    className="absolute -right-1.5 -top-1.5 h-6 w-6 rounded-full bg-slate-900 text-xs text-white">✕</button>
                </span>))}
              <button type="button" disabled={uploading !== null} onClick={() => { fileFor.current = i; fileInput.current?.click(); }}
                className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-sm font-medium text-violet-700 disabled:opacity-60">
                {uploading === i ? "Uploading…" : "📷 Add photo"}</button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setExtras((xs) => [...xs, { description: "", amount: "", photoIds: [] }])}
          className="w-full rounded-lg border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-700">＋ Add an extra</button>
        <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(ev) => addPhotos(ev.target.files)} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 space-y-3">
        <label className="block text-xs text-slate-600">Your invoice # <span className="text-slate-400">(optional)</span>
          <input value={refNumber} onChange={(e) => setRef(e.target.value)} className={input} /></label>
        <label className="block text-xs text-slate-600">Note for the office <span className="text-slate-400">(optional)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={input} /></label>
      </section>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-slate-600">Invoice total{extraTotal > 0 ? ` (incl. ${usd(extraTotal)} extras)` : ""}</span>
          <span className="text-xl font-bold tabular-nums text-slate-900">{usd(total)}</span>
        </div>
        {msg?.error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm text-red-800">{msg.error}</p>}
        {msg?.ok && <p className="rounded-md border border-green-200 bg-green-50 px-3 py-1.5 text-sm text-green-900">{msg.ok}</p>}
        <button type="button" onClick={send} disabled={busy || uploading !== null}
          className="w-full rounded-xl bg-violet-700 py-3.5 text-base font-semibold text-white active:bg-violet-800 disabled:opacity-60">
          {busy ? "Sending…" : start ? "Send invoice again" : "Send invoice"}</button>
      </div>
    </div>
  );
}
