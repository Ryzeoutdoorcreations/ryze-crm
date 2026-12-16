"use client";
import { useState, useTransition } from "react";
import { closeBug, fixBug, fixedBug, setAutoFix } from "@/app/(app)/bugs/actions";

/** Opens the bug reporter (same as More > Report a bug). */
export function ReportBugButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("ryze:report-bug"))}
      className={className ?? "min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white"}>🐞 Report a bug</button>
  );
}

/** Owner/Admin actions on one report. */
export function BugActions({ id, status, hasIssue }: { id: string; status: string; hasIssue: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>) => start(async () => {
    setErr(null);
    try { const r = await fn(); if ("error" in r && r.error) setErr(r.error); } catch (e) { setErr((e as Error).message); }
  });
  const btn = "min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-50";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {status !== "fixed" && status !== "fix_ready" && (
          <button type="button" disabled={pending} onClick={() => run(() => fixBug(id))} className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white disabled:opacity-50">
            {pending ? "Working…" : status === "new" && !hasIssue ? "✨ Fix it" : status === "fixing" ? "↻ Start the fix again" : "✨ Have Claude try again"}</button>
        )}
        {status === "fix_ready" && (
          <button type="button" disabled={pending} onClick={() => run(() => fixBug(id))} className={btn}>↻ Make a new fix</button>
        )}
        {status !== "fixed" && <button type="button" disabled={pending} onClick={() => run(() => fixedBug(id))} className={btn}>✓ Mark fixed</button>}
        {status !== "closed" && status !== "fixed" && <button type="button" disabled={pending} onClick={() => run(() => closeBug(id))} className={`${btn} text-slate-600`}>Close, not a bug</button>}
      </div>
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
    </div>
  );
}

export function AutoFixSwitch({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const [val, setVal] = useState(on);
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block text-sm font-medium text-slate-900">Fix new reports automatically</span>
        <span className="block text-xs text-slate-500">{val ? "Claude starts on every new report right away." : "Reports wait until you tap Fix it."} Fixes still only go live when you approve them.</span>
      </span>
      <input type="checkbox" checked={val} disabled={pending} onChange={(e) => { const v = e.target.checked; setVal(v); start(async () => { await setAutoFix(v); }); }}
        className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-violet-600 checked:before:translate-x-[1.375rem]" />
    </label>
  );
}

export function CopyKey({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">{shown ? value : "•".repeat(24)}</code>
      <button type="button" onClick={() => setShown((s) => !s)} className="min-h-9 rounded-md border border-slate-300 px-3 text-sm">{shown ? "Hide" : "Show"}</button>
      <button type="button" onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
        className="min-h-9 rounded-md bg-violet-700 px-3 text-sm font-medium text-white">{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
