"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignBillJobAction, deleteBillAction, reopenBillAction, saveBillAction, type BillInput } from "@/app/(app)/jobs/bill-actions";

const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50";
const primary = "rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const field = "w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm";
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Bills need to stay readable, so photos are kept bigger than regular job photos (longest side 2000px). */
async function prepare(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 3_000_000 && (file.type === "image/jpeg" || file.type === "image/png")) { bmp.close(); return file; }
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

/** Two big buttons: take a photo of the bill, or pick a PDF / photo. Each file is uploaded, then read. */
export function BillUploader({ jobId }: { jobId: string }) {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null), picker = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files];
    for (const [i, raw] of list.entries()) {
      const of = list.length > 1 ? ` (${i + 1} of ${list.length})` : "";
      try {
        setStatus(`Uploading${of}…`);
        const file = await prepare(raw);
        const fd = new FormData();
        fd.set("jobId", jobId); fd.set("file", file);
        const up = await fetch("/api/bills", { method: "POST", body: fd });
        const u = await up.json().catch(() => ({ error: "Upload failed. Check your connection and try again." }));
        if (!up.ok || !u.id) throw new Error(u.error ?? "Upload failed.");
        router.refresh();
        setStatus(`Reading the bill${of}… this takes about 10–20 seconds`);
        const rd = await fetch(`/api/bills/${u.id}/read`, { method: "POST" });
        const r = await rd.json().catch(() => ({ ok: false, message: "Reading didn't finish. Tap Read again on the bill, or type the numbers in." }));
        // A bill that couldn't be read shows why on the bill itself.
        if (!r.ok && !rd.ok) setError(r.error ?? r.message ?? "Reading didn't finish.");
      } catch (e) { setError((e as Error).message); }
    }
    setStatus(null);
    if (camera.current) camera.current.value = "";
    if (picker.current) picker.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button type="button" onClick={() => camera.current?.click()} disabled={!!status} className={primary}>📷 Take photo of bill</button>
        <button type="button" onClick={() => picker.current?.click()} disabled={!!status} className={btn}>Upload PDF or photo</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => send(e.target.files)} />
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" multiple className="hidden" onChange={(e) => send(e.target.files)} />
      {status && <p className="rounded-md bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900" role="status">{status}</p>}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}

type Line = { description: string; quantity: string; unit: string; unitPrice: string; amount: string };
export type EditorBill = {
  id: string; status: string; vendorId: string | null; vendorName: string; billNumber: string; billDate: string; purchaseOrderId: string | null;
  tax: number | null; fees: number | null; total: number; notes: string;
  lines: { description: string; quantity: number; unit: string; unitPrice: number; amount: number }[];
};
const s = (n: number | null) => (n === null ? "" : String(n));
const n = (v: string) => { const x = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(x) ? x : 0; };

/** The PM's check: every number the reader found, editable, then Approve. */
export function BillEditor({ bill, vendors, pos }: { bill: EditorBill; vendors: { id: string; name: string }[]; pos: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [vendorId, setVendorId] = useState(bill.vendorId ?? "");
  const [vendorName, setVendorName] = useState(bill.vendorName);
  const [billNumber, setBillNumber] = useState(bill.billNumber);
  const [billDate, setBillDate] = useState(bill.billDate);
  const [poId, setPoId] = useState(bill.purchaseOrderId ?? "");
  const [lines, setLines] = useState<Line[]>(bill.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), unit: l.unit, unitPrice: String(l.unitPrice), amount: String(l.amount) })));
  const [tax, setTax] = useState(s(bill.tax));
  const [fees, setFees] = useState(s(bill.fees));
  const [total, setTotal] = useState(bill.total ? String(bill.total) : "");
  const [notes, setNotes] = useState(bill.notes);

  const lineSum = r2(lines.reduce((a, l) => a + n(l.amount), 0));
  const added = r2(lineSum + n(tax) + n(fees));
  const mismatch = lines.length > 0 && total !== "" && Math.abs(added - n(total)) > 0.5;

  const setLine = (i: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const next = { ...l, [k]: v };
    if ((k === "quantity" || k === "unitPrice") && next.quantity !== "" && next.unitPrice !== "") next.amount = String(r2(n(next.quantity) * n(next.unitPrice)));
    return next;
  }));

  function save(approve: boolean) {
    setError(null);
    const input: BillInput = { vendorId: vendorId || null, vendorName, billNumber, billDate, purchaseOrderId: poId || null,
      tax: tax === "" ? null : n(tax), fees: fees === "" ? null : n(fees), total: n(total), notes,
      lines: lines.map((l) => ({ description: l.description, quantity: n(l.quantity), unit: l.unit, unitPrice: n(l.unitPrice), amount: n(l.amount) })) };
    start(async () => {
      const r = await saveBillAction(bill.id, input, approve);
      if (r.error) setError(r.error); else router.refresh();
    });
  }
  function remove() {
    if (!confirm("Delete this bill and its photo?")) return;
    start(async () => { const r = await deleteBillAction(bill.id); if (r.error) setError(r.error); else router.refresh(); });
  }
  function readAgain() {
    setError(null);
    start(async () => {
      const r = await fetch(`/api/bills/${bill.id}/read`, { method: "POST" }).then((x) => x.json()).catch(() => ({ ok: false, message: "Reading didn't finish. Try again." }));
      if (!r.ok) setError(r.message ?? r.error ?? "Couldn't read it.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-600">Vendor
          <select value={vendorId} onChange={(e) => { setVendorId(e.target.value); setPoId(""); }} className={field}>
            <option value="">Other / not in the list</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label className="text-xs text-slate-600">Name on the bill<input value={vendorName} onChange={(e) => setVendorName(e.target.value)} className={field} /></label>
        <label className="text-xs text-slate-600">Bill / invoice #<input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} className={field} /></label>
        <label className="text-xs text-slate-600">Bill date<input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} className={field} /></label>
        <label className="text-xs text-slate-600 sm:col-span-2">For purchase order
          <select value={poId} onChange={(e) => setPoId(e.target.value)} className={field}>
            <option value="">Not for a PO (dump fee, store run, extra material…)</option>{pos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-600">Lines on the bill</p>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-4 gap-1.5 rounded-lg border border-slate-200 p-2 sm:grid-cols-[1fr_5rem_5rem_6rem_6rem_auto] sm:border-0 sm:p-0">
            <input value={l.description} onChange={(e) => setLine(i, "description", e.target.value)} placeholder="What it is" className={`${field} col-span-4 sm:col-span-1`} aria-label="Description" />
            <input value={l.quantity} onChange={(e) => setLine(i, "quantity", e.target.value)} inputMode="decimal" placeholder="Qty" className={field} aria-label="Quantity" />
            <input value={l.unit} onChange={(e) => setLine(i, "unit", e.target.value)} placeholder="Unit" className={field} aria-label="Unit" />
            <input value={l.unitPrice} onChange={(e) => setLine(i, "unitPrice", e.target.value)} inputMode="decimal" placeholder="Each $" className={field} aria-label="Unit price" />
            <input value={l.amount} onChange={(e) => setLine(i, "amount", e.target.value)} inputMode="decimal" placeholder="Line $" className={`${field} font-medium`} aria-label="Line total" />
            <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="col-span-4 text-right text-xs text-slate-500 hover:text-red-700 sm:col-span-1 sm:px-1" aria-label="Remove line">Remove</button>
          </div>
        ))}
        <button type="button" onClick={() => setLines((ls) => [...ls, { description: "", quantity: "1", unit: "", unitPrice: "", amount: "" }])} className="text-sm font-medium text-violet-700">+ Add line</button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-slate-600">Tax<input value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" className={field} /></label>
        <label className="text-xs text-slate-600">Delivery &amp; fees<input value={fees} onChange={(e) => setFees(e.target.value)} inputMode="decimal" className={field} /></label>
        <label className="text-xs font-semibold text-slate-800">Bill total<input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" className={`${field} font-semibold`} /></label>
      </div>
      <p className={`text-xs ${mismatch ? "text-amber-800 font-medium" : "text-slate-500"}`}>
        Lines {money(lineSum)} + tax + fees = {money(added)}{mismatch ? `, but the total says ${money(n(total))}. Check the photo.` : ""}
        {lines.length > 0 && total === "" && <button type="button" onClick={() => setTotal(String(added))} className="ml-2 font-medium text-violet-700">Use {money(added)} as the total</button>}
      </p>
      <label className="block text-xs text-slate-600">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. Credit coming for 2 broken pavers" className={field} /></label>

      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => save(true)} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">✓ Approve</button>
        <button type="button" disabled={pending} onClick={() => save(false)} className={btn}>Save for later</button>
        <button type="button" disabled={pending} onClick={readAgain} className={btn}>{pending ? "Working…" : "Read again"}</button>
        <button type="button" disabled={pending} onClick={remove} className={`${btn} ml-auto text-red-700`}>Delete</button>
      </div>
    </div>
  );
}

/** An approved bill: "Change it" puts it back to Check it. */
export function ReopenBill({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={pending} className={btn}
        onClick={() => start(async () => { const r = await reopenBillAction(id); if (r.error) setError(r.error); else router.refresh(); })}>Change it</button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

/** "Pick the job" for an emailed bill the CRM couldn't place. */
export function PickBillJob({ id, jobs }: { id: string; jobs: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [jobId, setJobId] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1">
      <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="min-w-0 basis-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm sm:flex-1 sm:basis-auto" aria-label="Job">
        <option value="">Pick the job…</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select>
      <button type="button" disabled={!jobId || pending} className={primary}
        onClick={() => start(async () => { const r = await assignBillJobAction(id, jobId); if (r.error) setError(r.error); else router.refresh(); })}>{pending ? "Saving…" : "Put on job"}</button>
      <button type="button" disabled={pending} className={`${btn} text-red-700`}
        onClick={() => { if (confirm("Delete this bill?")) start(async () => { const r = await deleteBillAction(id); if (r.error) setError(r.error); else router.refresh(); }); }}>Delete</button>
      {error && <span className="w-full text-xs text-red-700">{error}</span>}
    </span>
  );
}
