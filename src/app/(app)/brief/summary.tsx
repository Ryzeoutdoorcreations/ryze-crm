"use client";
import { useEffect, useState } from "react";
import { briefSummaryAction } from "./actions";

/** Onyx's "Focus today" on the brief. Written once a day; if today's isn't there yet it's written when the page opens. */
export function BriefSummary({ initial, canAsk }: { initial: string | null; canAsk: boolean }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(!initial && canAsk);
  const [err, setErr] = useState<string | null>(null);
  const run = async (refresh: boolean) => {
    setBusy(true); setErr(null);
    try { const r = await briefSummaryAction(refresh); if (r.text) setText(r.text); else setErr(r.error ?? "Try again."); }
    catch { setErr("Couldn't reach Onyx. Check your signal and try again."); }
    finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial && canAsk) void run(false); }, []);
  if (!canAsk && !text) return null;
  return (
    <section className="rounded-2xl bg-[linear-gradient(120deg,#1e1145,#3b0f7a_55%,#7e1a8a)] p-4 text-white sm:p-5" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-white/80">✨ Onyx · Focus today</h2>
        {canAsk && text && !busy && <button type="button" onClick={() => run(true)} className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">↻ Refresh</button>}
      </div>
      {busy ? <p className="mt-2 text-white/80">Onyx is reading today&apos;s numbers…</p>
        : text ? <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{text}</p>
        : <div className="mt-2 space-y-2"><p className="break-words text-sm text-white/80">{err}</p>
            {canAsk && <button type="button" onClick={() => run(true)} className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">↻ Try again</button>}</div>}
    </section>
  );
}
