"use client";
import { useState } from "react";
import { uploadJobberExport, runJobberImportStep, type ImportState } from "./actions";

const LABELS: Record<string, string> = {
  "customers.full": "customers", "customers.with_lead_source": "customers with a lead source", "customers.stub": "more customers (from quotes and jobs)", "customers.possible_duplicates": "possible duplicates flagged",
  properties: "properties", products: "price book items", quotes: "quotes", jobs: "jobs", visits: "visits", invoices: "invoices",
  "opportunities.from_requests": "leads from requests", "invoices.paid_with_balance_fixed": "deposits fixed (were marked paid with a balance)",
};

export default function ImportForm() {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ImportState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [fileNote, setFileNote] = useState<string | null>(null);
  const [totals, setTotals] = useState<Record<string, number>>({});

  // One file per request keeps each upload under Netlify's size limit; files load one after another.
  // A plain submit handler, not a form action: React holds a form action's state updates until it ends,
  // which would hide the progress bar for the whole import.
  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const files = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) { setError("Choose one or more files first."); return; }
    setBusy(true); setError(null); setState(null); setTotals({});
    const sum: Record<string, number> = {};
    try {
      for (const [i, file] of files.entries()) {
        setFileNote(files.length > 1 ? `File ${i + 1} of ${files.length}: ${file.name}` : file.name);
        const fd = new FormData();
        fd.set("file", file);
        const up = await uploadJobberExport(fd);
        if (!up.batchId) { setError(up.error ?? "Upload failed."); return; }
        let s: ImportState | null = null;
        let failures = 0;
        do {
          try { s = await runJobberImportStep(up.batchId); failures = 0; }
          catch { if (++failures > 3) throw new Error("Lost connection while loading. Upload the files again; it picks up safely."); continue; }
          setState(s);
          if (s.error) { setError(`${file.name}: ${s.error}`); return; }
        } while (!s?.done);
        // The duplicate check counts every customer each time, so keep its latest figure rather than a sum.
        for (const [k, v] of Object.entries(s.stats)) sum[k] = k === "customers.possible_duplicates" ? v : (sum[k] ?? 0) + v;
        setTotals({ ...sum });
      }
      setFileNote(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pct = Math.round((state?.overall ?? 0) * 100);
  const finished = !busy && state?.done && !error;
  const shown = Object.keys(totals).length ? totals : state?.stats ?? {};
  const opp = state ? Object.entries(shown).filter(([k]) => k.startsWith("opportunities.") && k !== "opportunities.from_requests").reduce((a, [, v]) => a + v, 0) : 0;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
      <form onSubmit={start} className="space-y-3">
        <input type="file" name="file" multiple accept=".json,.csv,application/json,text/csv" required disabled={busy}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-white" />
        <button disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 text-white font-medium disabled:opacity-50">
          {busy ? "Importing… keep this page open" : "Upload and import"}</button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {state && (
        <div className="space-y-2">
          <div className="h-2 w-full rounded bg-slate-100"><div className="h-2 rounded bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
          {fileNote && <p className="text-sm text-slate-500">{fileNote}</p>}
          <p className="text-sm text-slate-700">{finished ? "Import finished." : state.done ? "File loaded." : `${pct}% · ${state.stepName}`}</p>
          {finished && (
            <ul className="text-sm text-slate-600 list-disc pl-5">
              {Object.entries(shown).filter(([k]) => LABELS[k]).map(([k, v]) => <li key={k}>{v.toLocaleString()} {LABELS[k]}</li>)}
              {opp > 0 && <li>{opp.toLocaleString()} sales pipeline deals</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
