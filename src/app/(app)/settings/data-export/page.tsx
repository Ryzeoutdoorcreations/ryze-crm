import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { exportCounts, TABLE_COLUMNS, TABLE_NAMES, type TableName } from "@/lib/data-export";
import { feedState, serviceEmail } from "@/lib/data-feed";
import { removeKeyAction, saveKeyAction, saveSheetAction, sendNowAction, toggleFeedAction } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

const ABOUT: Record<TableName, string> = {
  leads: "One row per lead / sales deal",
  quotes: "One row per quote",
  jobs: "One row per job, with cost and profit once it has a signed contract",
  invoices: "One row per invoice",
  payments: "One row per payment or refund",
  customers: "One row per customer",
};

const azTime = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function DataExportPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings");
  const sp = await searchParams;
  const [counts, state, email] = await Promise.all([exportCounts(), feedState(), serviceEmail()]);
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${state.sheetId}/edit`;
  const run = state.lastRun;
  const btn = "shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Data export</h1>
        <p className="mt-1 text-slate-600">Six plain tables for your CFO&apos;s scorecard: one row per record, column names on line 1, every record ever made
          (including Jobber history, test, cancelled and voided ones, each marked so they can be filtered out).</p>
        <p className="mt-2 text-sm text-slate-500">Dates are Arizona time (2026-12-03 or 2026-12-03 14:30). Money is plain numbers. Yes/no columns are true or false. Only Owners see this page.</p>
      </div>

      {sp.ok && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{sp.ok}</p>}
      {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Download</h2>
        <ul className="mt-1 divide-y divide-slate-100">
          {TABLE_NAMES.map((t) => (
            <li key={t} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-slate-800">{t}.csv</span>
                <span className="ml-2 text-sm text-slate-500">{counts[t].toLocaleString()} {counts[t] === 1 ? "row" : "rows"}</span>
                <span className="block text-sm text-slate-500">{ABOUT[t]}</span>
                <details className="text-xs text-slate-400"><summary className="cursor-pointer">Columns</summary>{TABLE_COLUMNS[t].join(", ")}</details>
              </span>
              <a href={`/api/data-export/${t}`} download className={btn}>Download</a>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 font-semibold text-slate-900">Nightly Google Sheet</h2>
          <form action={toggleFeedAction}><input type="hidden" name="to" value={state.enabled ? "off" : "on"} />
            <button className={`rounded-full px-3 py-1 text-sm font-semibold ${state.enabled ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>{state.enabled ? "On" : "Off"}</button></form>
        </div>
        <p className="text-sm text-slate-600">Every night at 2 AM, RyzeOS writes all six tables into the Sheet, one tab each (leads, quotes, jobs, invoices, payments, customers).
          Each tab is replaced in full. Other tabs, like the CFO&apos;s guide, are left alone.</p>

        <form action={saveSheetAction} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm text-slate-700">Sheet
            <input name="sheet" defaultValue={sheetUrl} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-base" /></label>
          <button className={btn}>Save</button>
          <a href={sheetUrl} target="_blank" rel="noreferrer" className={btn}>Open</a>
        </form>

        {email ? (
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            <p>Google key saved. The Sheet must be shared with this address as an <b>Editor</b>:</p>
            <p className="mt-1 select-all break-all font-mono text-slate-900">{email}</p>
            <form action={removeKeyAction} className="mt-2"><button className="text-sm text-red-700 hover:underline">Remove key</button></form>
          </div>
        ) : (
          <form action={saveKeyAction} className="space-y-2">
            <label className="block text-sm text-slate-700">Google service account key (paste everything in the downloaded .json file)
              <textarea name="key" rows={5} required placeholder='{ "type": "service_account", ... }' className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs" /></label>
            <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white">Save key</button>
            <p className="text-xs text-slate-500">Stored encrypted and never shown again.</p>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
          <form action={sendNowAction}><button disabled={!email} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Send to Sheet now</button></form>
          <span className="text-sm text-slate-600">{run ? <>Last run {azTime(run.at)}: {run.ok ? <span className="text-green-700">all good</span> : <span className="text-red-700">had a problem</span>}</> : "Hasn't run yet."}</span>
        </div>
        {run && (
          <ul className="text-sm">
            {TABLE_NAMES.map((t) => { const r = run.tables[t]; return r ? (
              <li key={t} className={r.ok ? "text-slate-600" : "text-red-700"}>{r.ok ? "✓" : "✗"} {t}: {r.ok ? `${(r.rows ?? 0).toLocaleString()} rows` : r.error}</li>) : null; })}
          </ul>
        )}
      </section>
    </div>
  );
}
