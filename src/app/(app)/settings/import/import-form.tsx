"use client";
import { useState } from "react";
import { addJobberRecords, runJobberImportStep, startJobberImport, type ImportState } from "./actions";
import { parseClientsCsv, parseExport, type ExportData } from "@/lib/jobber-parse";

/** About 60 KB per request: small pieces keep each request quick and well inside every hosting and database limit. */
const CHUNK_BYTES = 60_000;

async function readFile(file: File): Promise<ExportData> {
  const text = await file.text();
  if (/\.csv$/i.test(file.name)) return parseClientsCsv(text);
  try { return parseExport(JSON.parse(text)); }
  catch (e) { throw new Error(e instanceof SyntaxError ? "this file isn't valid JSON." : (e as Error).message); }
}

/** Sends the file's records to the server in small pieces. */
async function upload(batchId: string, data: ExportData) {
  let seq = 0;
  for (const [entity, records] of Object.entries(data)) {
    let piece: unknown[] = [], size = 0;
    for (const r of records ?? []) {
      const n = JSON.stringify(r).length;
      if (piece.length && size + n > CHUNK_BYTES) { await send(batchId, seq++, entity, piece); piece = []; size = 0; }
      piece.push(r); size += n;
    }
    if (piece.length) await send(batchId, seq++, entity, piece);
  }
}

/** UTF-8 JSON as base64, so the hosting firewall sees letters and digits only (see addJobberRecords). */
function encode(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function send(batchId: string, seq: number, entity: string, piece: unknown[]) {
  const encoded = encode(piece);
  // A piece is saved under its own sequence number, so retrying one that failed can't duplicate it.
  for (let attempt = 1; ; attempt++) {
    let res: { error?: string };
    try { res = await addJobberRecords(batchId, seq, entity, encoded); }
    catch (e) {
      if (attempt < 3) { await new Promise((r) => setTimeout(r, 1500 * attempt)); continue; }
      throw new Error(`the server didn't accept part ${seq + 1} (${entity}, ${piece.length} records): ${(e as Error).message}`);
    }
    if (res.error) throw new Error(res.error);
    return;
  }
}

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
        let data: ExportData;
        try { data = await readFile(file); } catch (err) { setError(`${file.name}: ${(err as Error).message}`); return; }
        let batchId: string;
        try {
          const started = await startJobberImport(file.name);
          if (!started.batchId) throw new Error(started.error ?? "the upload couldn't start.");
          batchId = started.batchId;
          await upload(batchId, data);
        } catch (err) { setError(`${file.name}: ${(err as Error).message}`); return; }
        const up = { batchId };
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
