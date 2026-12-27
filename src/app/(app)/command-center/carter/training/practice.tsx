"use client";
import { useState, useTransition } from "react";
import { practiceAction, type Turn } from "./actions";

const DOES: Record<string, string> = {
  visit: "He'd alert you and Super Admin to book the visit",
  interested: "He'd alert you and Super Admin: ready to sign",
  person: "He'd alert you and Super Admin, then wait for a person",
  declined: "He'd stop texting them: that's a clear no",
};
const TRY = ["We didn't really like the rep", "It's too expensive", "We need to think about it", "Another company is $4,000 cheaper", "Does turf get hot?"];

/** The Owner plays the customer and sees how Carter answers. Nothing is texted or saved. */
export function Practice() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = (said: string) => {
    if (!said.trim() || busy) return;
    const next: Turn[] = [...turns, { from: "customer", text: said.trim() }];
    setTurns(next); setText(""); setError(null);
    start(async () => {
      const r = await practiceAction(next).catch(() => ({ error: "Carter couldn't answer right now. Try again." }) as { turn?: Turn; error?: string });
      if (r.turn) setTurns([...next, r.turn]);
      else { setTurns(turns); setText(said); setError(r.error ?? null); }
    });
  };
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Practice with Carter</h2>
          <p className="text-xs text-slate-500">You play the customer. Nothing is texted.</p>
        </div>
        {!!turns.length && <button type="button" disabled={busy} onClick={() => { setTurns([]); setError(null); }} className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium">Start over</button>}
      </div>
      {turns.length ? (
        <ul className="space-y-2" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className={t.from === "customer" ? "text-right" : ""}>
              {t.text && <p className={`inline-block max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-left text-sm ${t.from === "customer" ? "bg-violet-700 text-white" : "bg-slate-100 text-slate-900"}`}>{t.text}</p>}
              {t.why && <p className="mt-1 text-xs text-slate-600">He&apos;d note: {t.why}</p>}
              {t.signal && <p className="mt-1 text-xs font-medium text-emerald-700">{DOES[t.signal]}</p>}
            </li>
          ))}
          {busy && <li className="text-sm text-slate-500">Carter is writing…</li>}
        </ul>
      ) : (
        <div className="flex flex-wrap gap-2">{TRY.map((t) => <button key={t} type="button" onClick={() => send(t)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm">{t}</button>)}</div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label="What the customer says" placeholder="What would a customer say?" className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base" />
        <button disabled={busy || !text.trim()} className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white disabled:opacity-50">Send</button>
      </form>
    </section>
  );
}
