"use client";
import { useEffect } from "react";
import Link from "next/link";

/**
 * Safety net (2026-12-03): if one screen crashes, show this inside the normal app frame (top bar and tabs stay) instead
 * of a blank page, with a way to try again. The error code helps Claude find the cause in the Netlify logs.
 */
export default function ScreenError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("[screen error]", error); }, [error]);
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-slate-800">
      <h1 className="text-lg font-semibold text-slate-900">This screen didn&apos;t load</h1>
      <p className="text-sm">Something went wrong on our side. Your saved work is safe. Try again, and if it keeps happening, tap Report it so it gets fixed.</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => reset()} className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white">Try again</button>
        <button onClick={() => window.location.reload()} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Reload</button>
        <button onClick={() => window.dispatchEvent(new CustomEvent("ryze:report-bug", { detail: { note: `This screen didn't load.${error.digest ? ` (Error code ${error.digest})` : error.message ? ` (${error.message.slice(0, 200)})` : ""}\n\nWhat I was doing: ` } }))}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">🐞 Report it</button>
        <Link href="/" className="grid min-h-11 place-items-center rounded-lg px-4 text-sm font-medium text-violet-700">Home</Link>
      </div>
      {error.digest ? <p className="text-xs text-slate-500">Error code: {error.digest}</p> : error.message && <p className="break-words text-xs text-slate-500">Details: {error.message.slice(0, 200)}</p>}
    </div>
  );
}
