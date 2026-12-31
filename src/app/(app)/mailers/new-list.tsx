"use client";
import { useRef, useState, useTransition } from "react";
import { countMaricopaAction, pullMaricopaAction, uploadCsvAction } from "./actions";

const input = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base";
const label = "block text-sm font-medium text-slate-700";

/** New list: pull new builds from the Maricopa assessor (free), or upload a list seller's CSV (Tucson, new-homeowner lists). */
export function NewList({ cities, year, maxPull }: { cities: string[]; year: number; maxPull: number }) {
  const [tab, setTab] = useState<"county" | "csv">("county");
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"count" | "pull" | "csv" | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const defaults = ["Chandler", "Gilbert", "Mesa", "Queen Creek", "Scottsdale", "Tempe", "San Tan Valley"];

  const run = (kind: "count" | "pull" | "csv", fn: () => Promise<{ error?: string; count?: number } | void>) => {
    setError(null); setBusy(kind);
    start(async () => {
      const r = await fn();
      if (r && "count" in r && r.count != null) setCount(r.count);
      if (r?.error) setError(r.error);
      setBusy(null);
    });
  };
  const chip = (on: boolean) => `flex-1 rounded-md px-3 py-2 text-sm font-medium ${on ? "bg-slate-900 text-white" : "text-slate-700"}`;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold text-slate-900">New list</h2>
      <div className="flex rounded-lg border border-slate-300 p-0.5">
        <button type="button" className={chip(tab === "county")} onClick={() => setTab("county")}>New builds (Phoenix metro, free)</button>
        <button type="button" className={chip(tab === "csv")} onClick={() => setTab("csv")}>Upload a CSV</button>
      </div>

      {tab === "county" ? (
        <form ref={form} className="space-y-4" onChange={() => setCount(null)} action={(fd) => run("pull", () => pullMaricopaAction(fd))}>
          <p className="text-sm text-slate-600">Single-family homes the Maricopa County Assessor shows as built in or after the year you pick. Builder-owned homes and current customers are left off the print file automatically.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label} htmlFor="ml-name">List name (optional)</label>
              <input id="ml-name" name="name" className={input} placeholder="e.g. East Valley new builds Dec" /></div>
            <div><label className={label} htmlFor="ml-year">Built in or after</label>
              <select id="ml-year" name="builtFrom" defaultValue={String(year - 1)} className={input}>
                {[year, year - 1, year - 2, year - 3].map((y) => <option key={y} value={y}>{y}</option>)}
              </select></div>
            <div><label className={label} htmlFor="ml-months">Moved in within</label>
              <select id="ml-months" name="months" defaultValue="12" className={input}>
                <option value="3">3 months</option><option value="6">6 months</option><option value="12">12 months</option>
                <option value="24">2 years</option><option value="">Any time</option>
              </select></div>
            <div><label className={label} htmlFor="ml-value">Home value at least</label>
              <input id="ml-value" name="minValue" inputMode="numeric" className={input} placeholder="$400,000" /></div>
            <div><label className={label} htmlFor="ml-lot">Lot at least (sq ft)</label>
              <input id="ml-lot" name="minLot" inputMode="numeric" className={input} placeholder="6,000" /></div>
            <label className="flex min-h-11 items-center gap-3 self-end text-base text-slate-700">
              <input type="checkbox" name="occupied" defaultChecked className="h-5 w-5 accent-violet-700" /> Owner lives there (no rentals)</label>
          </div>
          <fieldset>
            <legend className={label}>Cities <span className="font-normal text-slate-500">(none picked = whole county)</span></legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {cities.map((c) => (
                <label key={c} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-slate-300 px-3 text-sm has-[:checked]:border-violet-500 has-[:checked]:bg-violet-50 has-[:checked]:text-violet-800">
                  <input type="checkbox" name="city" value={c} defaultChecked={defaults.includes(c)} className="h-4 w-4 accent-violet-700" />{c}
                </label>))}
            </div>
          </fieldset>
          {count != null && (
            <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
              <b>{count.toLocaleString()}</b> homes match (before the home value filter).{" "}
              {count > maxPull ? `A pull takes the ${maxPull.toLocaleString()} most recent move-ins. Pick fewer cities or a shorter move-in window for the rest.` : "The home value filter is applied when you pull."}
            </p>)}
          {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" disabled={pending} onClick={() => form.current && run("count", () => countMaricopaAction(new FormData(form.current!)))}
              className="h-12 flex-1 rounded-lg border border-violet-300 text-base font-semibold text-violet-800 disabled:opacity-50">{busy === "count" ? "Counting…" : "How many?"}</button>
            <button disabled={pending} className="h-12 flex-1 rounded-lg bg-violet-700 text-base font-semibold text-white disabled:opacity-50">{busy === "pull" ? "Pulling homes…" : "Pull homes"}</button>
          </div>
        </form>
      ) : (
        <form className="space-y-4" action={(fd) => run("csv", () => uploadCsvAction(fd))}>
          <p className="text-sm text-slate-600">For Tucson or a bought new-homeowner list. Needs an <b>Address</b> column plus <b>City</b> or <b>Zip</b>. Owner, Year built, Value, Lot size and Sale date are used for the score when they&apos;re there.</p>
          <div><label className={label} htmlFor="ml-cname">List name (optional)</label>
            <input id="ml-cname" name="name" className={input} placeholder="e.g. Tucson new homeowners Dec" /></div>
          <input type="file" name="file" accept=".csv,text/csv" required className="block w-full text-base file:mr-3 file:h-11 file:rounded-lg file:border-0 file:bg-violet-50 file:px-4 file:font-semibold file:text-violet-800" />
          {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <button disabled={pending} className="h-12 w-full rounded-lg bg-violet-700 text-base font-semibold text-white disabled:opacity-50">{busy === "csv" ? "Reading…" : "Upload list"}</button>
        </form>
      )}
    </section>
  );
}
