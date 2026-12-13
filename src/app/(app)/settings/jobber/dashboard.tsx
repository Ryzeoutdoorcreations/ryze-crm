"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { controlJobberRun, disconnectJobber, skipJobberStep, driveJobber, jobberView, startJobberRun, type JobberView } from "./actions";

const MODE: Record<string, string> = { full: "Full migration", incremental: "Sync changes", dry_run: "Dry run (check only)" };
const STATUS: Record<string, [string, string]> = {
  running: ["Running", "bg-violet-100 text-violet-800"], rolling_back: ["Undoing", "bg-amber-100 text-amber-800"], paused: ["Paused", "bg-amber-100 text-amber-800"],
  done: ["Finished", "bg-emerald-100 text-emerald-800"], failed: ["Failed", "bg-red-100 text-red-800"], cancelled: ["Cancelled", "bg-slate-100 text-slate-700"], rolled_back: ["Undone", "bg-slate-100 text-slate-700"],
};
const fmt = (n?: number | null) => (n == null ? "–" : n.toLocaleString());
const usd = (n?: number | null) => (n == null ? "–" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold text-slate-900">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

const btn = "rounded-xl px-4 py-2.5 text-sm font-medium transition active:scale-[0.98] disabled:opacity-50";

export default function JobberDashboard({ initial, callback }: { initial: JobberView; callback: string }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = v.run;
  const active = !!run && ["running", "rolling_back"].includes(run.status);
  const driving = useRef(false);

  // While a run is active, keep it moving from here too (the background worker does the same when this page is closed).
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const loop = async () => {
      while (!stop) {
        if (!driving.current) {
          driving.current = true;
          try { setV(await driveJobber()); } catch { /* network blip: try again */ } finally { driving.current = false; }
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    };
    loop();
    return () => { stop = true; };
  }, [active]);

  const act = useCallback(async (fn: () => Promise<{ error?: string }>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      if (r.error) setMsg(r.error);
      setV(await jobberView());
    } finally { setBusy(false); }
  }, []);

  const rec = run?.reconciliation as Any | null;
  return (
    <div className="space-y-5">
      {msg && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{msg}</p>}

      <Card title="1. Connect Jobber" right={v.connection.connected ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">Connected</span> : null}>
        {!v.configured ? (
          <div className="space-y-2 text-sm text-slate-700">
            <p>First make a free app in Jobber&apos;s Developer Center, then add its keys in Netlify as <code className="rounded bg-slate-100 px-1">JOBBER_CLIENT_ID</code> and <code className="rounded bg-slate-100 px-1">JOBBER_CLIENT_SECRET</code> and redeploy.</p>
            <p>Use this as the app&apos;s <b>OAuth Callback URL</b>:</p>
            <code className="block break-all rounded-lg bg-slate-100 p-2 text-xs">{callback}</code>
          </div>
        ) : v.connection.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700">
            <p>Jobber account: <b>{v.connection.accountName ?? "connected"}</b>{v.connection.connectedAt && <span className="text-slate-500"> · since {when(v.connection.connectedAt)}</span>}
              {v.connection.version && <span className="text-slate-500"> · API {v.connection.version}</span>}</p>
            <div className="flex gap-2">
              <a href="/api/jobber/oauth/start" className={`${btn} border border-slate-300 text-slate-700`}>Reconnect</a>
              <button disabled={busy} onClick={() => act(disconnectJobber, "Forget the Jobber connection? You can connect again any time.")} className={`${btn} border border-slate-300 text-slate-700`}>Disconnect</button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-slate-700">
            <p>Keys are set. Sign in to Jobber as the account owner and allow access. RyzeOS only asks for read access.</p>
            <a href="/api/jobber/oauth/start" className={`${btn} inline-block bg-violet-600 text-white`}>Connect Jobber</a>
            <p className="text-xs text-slate-500">Callback URL in your Jobber app must be exactly: <span className="break-all">{callback}</span></p>
          </div>
        )}
      </Card>

      <Card title="2. Copy your data">
        <div className="grid gap-2 sm:grid-cols-3">
          <button disabled={busy || active || !v.connection.connected} onClick={() => act(() => startJobberRun("dry_run"))} className={`${btn} border border-violet-300 bg-violet-50 text-violet-800`}>
            Dry run<span className="block text-xs font-normal">Checks everything, changes nothing</span></button>
          <button disabled={busy || active || !v.connection.connected} onClick={() => act(() => startJobberRun("full"), "Start the full migration? It copies everything from Jobber into RyzeOS. You can undo it afterwards.")} className={`${btn} bg-violet-600 text-white`}>
            Full migration<span className="block text-xs font-normal opacity-90">Everything, from the very first record</span></button>
          <button disabled={busy || active || !v.connection.connected || !v.canSync} onClick={() => act(() => startJobberRun("incremental"))} className={`${btn} border border-slate-300 text-slate-700`}>
            Sync changes<span className="block text-xs font-normal">New or changed since the last run</span></button>
        </div>
        <p className="mt-3 text-xs text-slate-500">You can close this page: it keeps going on its own. A big account can take an hour or more because Jobber limits how fast apps may read.
          Files are saved to {v.storage === "supabase" ? "Supabase Storage" : v.storage === "blobs" ? "Netlify storage (add the Supabase keys to use Supabase Storage)" : "the database (test copy)"}.</p>
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Invoices from Jobber are history only: keep collecting and closing them in Jobber. They never count as owed in RyzeOS and can&apos;t be paid here.
          On your last day in Jobber, run <b>Sync changes</b> once more so their final paid status comes over. Anything still unpaid after that: open the invoice and tap <b>Bill the rest in RyzeOS</b>.</p>
      </Card>

      {run && (
        <Card title={`${MODE[run.mode] ?? run.mode}, started ${when(run.startedAt)}`} right={<span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[run.status]?.[1] ?? ""}`}>{STATUS[run.status]?.[0] ?? run.status}</span>}>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-sm text-slate-600"><span>{run.status === "done" ? "Finished" : run.phaseLabel}</span><span>{Math.round(run.progress * 100)}%</span></div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${Math.round(run.progress * 100)}%` }} /></div>
              {run.since && <p className="mt-1 text-xs text-slate-500">Changes since {when(run.since)}</p>}
            </div>
            {run.status === "running" && (run.wait || run.lastStepAt) && (
              <p className="text-xs text-slate-500" data-testid="jobber-wait">{run.wait ? `${run.wait.why}. ` : ""}{run.lastStepAt ? `Last worked on ${when(run.lastStepAt)}.` : ""}</p>)}
            {run.error && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Last problem: {run.error}{run.status === "paused" ? " · Tap Resume to try again." : " · Retrying."}</p>}
            <div className="flex flex-wrap gap-2">
              {run.status === "running" && <button disabled={busy} onClick={() => act(() => controlJobberRun(run.id, "pause"))} className={`${btn} border border-slate-300 text-slate-700`}>Pause</button>}
              {run.status === "paused" && <button disabled={busy} onClick={() => act(() => controlJobberRun(run.id, "resume"))} className={`${btn} bg-violet-600 text-white`}>Resume</button>}
              {run.status === "running" && run.skippable && (
                <button disabled={busy} onClick={() => act(() => skipJobberStep(run.id, run.phase), `Skip the rest of ${run.phaseLabel} for now and go on to the next step? What's already read stays. Run Full migration again later (overnight is best) to finish it.`)}
                  className={`${btn} border border-slate-300 text-slate-700`}>Skip {run.phaseLabel}</button>)}
              {["running", "paused"].includes(run.status) && <button disabled={busy} onClick={() => act(() => controlJobberRun(run.id, "cancel"), "Stop this run? What it already copied stays (you can undo it).")} className={`${btn} border border-slate-300 text-slate-700`}>Cancel</button>}
            </div>
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2 sm:px-2">What</th><th className="px-2 py-2 text-right">In Jobber</th><th className="px-2 py-2 text-right">Read</th>
                  <th className="px-2 py-2 text-right">{run.mode === "dry_run" ? "Would add" : "Added"}</th><th className="px-2 py-2 text-right">{run.mode === "dry_run" ? "Would update" : "Updated"}</th>
                  <th className="px-2 py-2 text-right">Same</th><th className="px-2 py-2 text-right">Failed</th></tr></thead>
                <tbody>
                  {run.rows.map((r) => (
                    <tr key={r.key} className={`border-b border-slate-100 ${r.state === "now" ? "bg-violet-50" : ""}`}>
                      <td className="px-4 py-2 sm:px-2"><span className="mr-1.5">{r.s?.skippedPhase ? "⤼" : r.state === "done" ? "✓" : r.state === "now" ? "▸" : "·"}</span>{r.label}{r.s?.skippedPhase && <span className="ml-1 text-xs text-slate-500">(skipped)</span>}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.s?.total)}</td><td className="px-2 py-2 text-right tabular-nums">{fmt(r.s?.fetched)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(r.s?.created)}</td><td className="px-2 py-2 text-right tabular-nums">{fmt(r.s?.updated)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-500">{fmt(r.s?.unchanged)}</td>
                      <td className={`px-2 py-2 text-right tabular-nums ${r.s?.failed ? "font-semibold text-red-700" : ""}`}>{fmt(r.s?.failed)}</td>
                    </tr>))}
                </tbody>
              </table>
            </div>
            {run.log.length > 0 && run.status !== "done" && (
              <details className="text-sm text-slate-600" data-testid="jobber-steps"><summary className="cursor-pointer font-medium text-slate-800">Recent steps</summary>
                <ul className="mt-1 space-y-0.5 text-xs">{run.log.map((l, i) => (
                  <li key={i}>{when(l.at)} · {(l.ms / 1000).toFixed(1)} s · {l.phase} · asked {l.size} · read {l.read}{l.note ? ` · ${l.note}` : ""}</li>))}</ul></details>)}
            {run.notes.length > 0 && (
              <details className="text-sm text-slate-600"><summary className="cursor-pointer font-medium text-slate-800">Notes ({run.notes.length})</summary>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{run.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>)}
            {v.failures.length > 0 && (
              <details className="text-sm" open={!active}><summary className="cursor-pointer font-medium text-red-800">Records that didn&apos;t import ({v.failures.length}{v.failures.length >= 60 ? "+" : ""})</summary>
                <ul className="mt-2 space-y-1">{v.failures.map((f, i) => <li key={i} className="rounded-lg bg-red-50 p-2 text-red-900"><b>{f.entity}</b>: {f.error} <span className="break-all text-xs text-red-700/70">{f.jobberId}</span></li>)}</ul>
                <p className="mt-1 text-xs text-slate-500">Fix the cause (for example a number already used in RyzeOS) and run Sync changes or Full migration again: failed records are retried.</p></details>)}
            {run.mode === "dry_run" && v.previews.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer font-medium text-slate-800">Preview: examples of what would change</summary>
                <ul className="mt-2 space-y-1">{v.previews.map((p, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 p-2"><b>{p.entity}</b> · {p.action === "would_create" ? "new" : "update"}
                    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-600">{JSON.stringify(p.before, null, 1)}</pre></li>))}</ul></details>)}
          </div>
        </Card>
      )}

      {rec && (
        <Card title="3. Totals check against Jobber">
          <div className="space-y-4 text-sm">
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="w-full min-w-[480px]">
                <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-2 sm:px-2"></th><th className="px-2 py-2 text-right">Jobber says</th><th className="px-2 py-2 text-right">Backed up</th><th className="px-2 py-2 text-right">In RyzeOS</th><th className="px-2 py-2"></th></tr></thead>
                <tbody>{(rec.counts as Any[]).map((c) => {
                  const ok = c.jobber == null || (c.backedUp >= c.jobber && c.inRyzeOS >= c.jobber);
                  return <tr key={c.entity} className="border-b border-slate-100"><td className="px-4 py-2 sm:px-2">{c.label}</td><td className="px-2 py-2 text-right tabular-nums">{fmt(c.jobber)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmt(c.backedUp)}</td><td className="px-2 py-2 text-right tabular-nums">{fmt(c.inRyzeOS)}</td><td className="px-2 py-2">{ok ? "✅" : "⚠️"}</td></tr>;
                })}</tbody>
              </table>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["total", "paid", "balance"] as const).map((k) => {
                const j = rec.invoices.jobber[k], r = rec.invoices.ryzeos[k], ok = Math.abs(j - r) < 0.02;
                return <div key={k} className={`rounded-xl p-3 ${ok ? "bg-emerald-50" : "bg-amber-50"}`}><p className="text-xs uppercase tracking-wide text-slate-500">Invoices {k === "total" ? "invoiced" : k === "paid" ? "paid" : "outstanding"}</p>
                  <p className="mt-0.5">Jobber {usd(j)} · RyzeOS {usd(r)} {ok ? "✅" : "⚠️"}</p></div>;
              })}
              <div className={`rounded-xl p-3 ${Math.abs(rec.payments.jobber.total - rec.payments.ryzeos.total) < 0.02 ? "bg-emerald-50" : "bg-amber-50"}`}><p className="text-xs uppercase tracking-wide text-slate-500">Payments ({fmt(rec.payments.jobber.count)} in Jobber)</p>
                <p className="mt-0.5">Jobber {usd(rec.payments.jobber.total)} · RyzeOS {usd(rec.payments.ryzeos.total)}</p></div>
            </div>
            {rec.unappliedDeposits > 0 && <p className="text-slate-700">Deposits collected in Jobber but not yet on an invoice: <b>{usd(rec.unappliedDeposits)}</b>. Add them to the right invoices in RyzeOS when the jobs are invoiced.</p>}
            {rec.upcomingVisits > 0 && <p className="text-slate-700"><b>{rec.upcomingVisits}</b> Jobber visits are still in the future. Re-book them in RyzeOS before you cancel Jobber.</p>}
            {rec.files && <p className="text-slate-700">Files: {fmt(rec.files.saved ?? 0)} saved{rec.files.failed ? `, ${fmt(rec.files.failed)} couldn't be copied (download those from Jobber by hand)` : ""}{rec.files.pending ? `, ${fmt(rec.files.pending)} still waiting` : ""}.</p>}
            {rec.invoices.mismatches?.length > 0 && (
              <details><summary className="cursor-pointer font-medium text-amber-900">Invoices that don&apos;t match ({rec.invoices.mismatches.length})</summary>
                <ul className="mt-1 space-y-0.5">{(rec.invoices.mismatches as Any[]).map((m) => <li key={m.number}>#{m.number}: {m.problem} · Jobber {usd(m.jobber.total)} / {usd(m.jobber.balance)} due{m.ryzeos ? ` · RyzeOS ${usd(m.ryzeos.total)} / ${usd(m.ryzeos.balance)} due` : ""}</li>)}</ul></details>)}
          </div>
        </Card>
      )}

      {v.backup.length > 0 && (
        <Card title="Raw backup (everything exactly as Jobber sent it)">
          <p className="mb-2 text-sm text-slate-600">JSON files, 2,000 records each. Save them with your other records: they are a full copy even after Jobber is cancelled.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {v.backup.map((b) => (
              <li key={b.entity} className="flex flex-wrap items-center gap-2 py-2"><span className="flex-1 font-medium text-slate-800">{b.entity.replace(/_/g, " ")} <span className="font-normal text-slate-500">{fmt(b.count)}</span></span>
                {Array.from({ length: Math.ceil(b.count / 2000) }, (_, i) => <a key={i} href={`/api/jobber/backup?entity=${b.entity}&part=${i + 1}`} download className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700">Part {i + 1}</a>)}</li>))}
          </ul>
        </Card>
      )}

      {v.history.length > 0 && (
        <Card title="Past runs">
          <ul className="divide-y divide-slate-100 text-sm">
            {v.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1">{MODE[h.mode] ?? h.mode} · {when(h.startedAt)} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${STATUS[h.status]?.[1] ?? ""}`}>{STATUS[h.status]?.[0] ?? h.status}</span>
                  <span className="block text-xs text-slate-500">{fmt(h.created)} added · {fmt(h.updated)} updated · {fmt(h.failed)} failed</span></span>
                {v.undoId === h.id && <button disabled={busy || active} onClick={() => act(() => controlJobberRun(h.id, "undo"), "Undo this run? Records it added are removed and records it changed go back to how they were. Anything your team added since stays.")} className={`${btn} border border-red-300 text-red-700`}>Undo this run</button>}
              </li>))}
          </ul>
        </Card>
      )}

      {v.fields && (
        <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-900">What Jobber&apos;s API gives us</summary>
          <ul className="mt-2 space-y-1 text-slate-700">{v.fields.map((f) => (
            <li key={f.label}><b>{f.label}</b>: {f.type ? `${f.available} fields` : "not available"}{f.missing.length > 0 && f.type ? <span className="text-slate-500"> · not offered: {f.missing.join(", ")}</span> : null}</li>))}</ul>
        </details>
      )}

      <p className="text-sm text-slate-500">Have Jobber export files instead? <a href="/settings/import" className="font-medium text-violet-700 hover:underline">Upload them here</a>.</p>
    </div>
  );
}
