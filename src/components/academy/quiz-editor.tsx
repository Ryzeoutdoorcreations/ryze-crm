"use client";
import { useState, useTransition } from "react";
import type { Quiz, QuizQuestion } from "@/lib/academy";

const blank = (): QuizQuestion => ({ q: "", choices: ["", ""], answer: 0 });
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";

/** Edit quiz questions. With `save`, it has its own Save button; with `onChange`, the parent saves. */
export function QuizEditor({ initial, save, onChange }: { initial: Quiz | null; save?: (q: Quiz) => Promise<{ ok: boolean; count: number }>; onChange?: (q: Quiz) => void }) {
  const [qs, setQs] = useState<QuizQuestion[]>(initial?.questions ?? []);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const set = (next: QuizQuestion[]) => { setQs(next); setMsg(""); onChange?.({ questions: next }); };
  const upd = (i: number, p: Partial<QuizQuestion>) => set(qs.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <div className="mt-3 space-y-3">
      {qs.map((x, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">Question {i + 1}
            <span className="flex gap-3">
              {i > 0 && <button type="button" onClick={() => { const n = [...qs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(n); }}>↑</button>}
              <button type="button" onClick={() => set(qs.filter((_, k) => k !== i))} className="text-rose-700">Remove</button>
            </span>
          </div>
          <textarea value={x.q} onChange={(e) => upd(i, { q: e.target.value })} rows={2} placeholder="The question" className={field} />
          {x.choices.map((c, j) => (
            <label key={j} className="flex items-center gap-2">
              <input type="radio" checked={x.answer === j} onChange={() => upd(i, { answer: j })} className="h-5 w-5 shrink-0" aria-label="Correct answer" />
              <input value={c} onChange={(e) => upd(i, { choices: x.choices.map((cc, k) => (k === j ? e.target.value : cc)) })} placeholder={`Answer ${j + 1}`} className={field} />
              {x.choices.length > 2 && <button type="button" onClick={() => upd(i, { choices: x.choices.filter((_, k) => k !== j), answer: x.answer === j ? 0 : x.answer > j ? x.answer - 1 : x.answer })} className="shrink-0 px-1 text-slate-400" aria-label="Remove answer">✕</button>}
            </label>
          ))}
          <div className="flex items-center justify-between text-xs text-slate-500"><span>● marks the right answer</span>
            {x.choices.length < 6 && <button type="button" onClick={() => upd(i, { choices: [...x.choices, ""] })} className="font-semibold text-violet-700">+ Answer</button>}</div>
          <input value={x.explain ?? ""} onChange={(e) => upd(i, { explain: e.target.value })} placeholder="Why (shown after they answer, optional)" className={field} />
        </div>
      ))}
      <div className="flex gap-2">
        <button type="button" onClick={() => set([...qs, blank()])} className="flex-1 rounded-xl border border-violet-300 py-2.5 text-sm font-semibold text-violet-800">+ Question</button>
        {save && <button type="button" disabled={busy} onClick={() => start(async () => { const r = await save({ questions: qs }); setMsg(r.count ? `Saved: ${r.count} question${r.count === 1 ? "" : "s"}.` : "Saved: no quiz."); })}
          className="flex-1 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save quiz"}</button>}
      </div>
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      {qs.length > 0 && <p className="text-xs text-slate-500">Questions need the question, at least 2 answers and a right answer, or they&apos;re skipped.</p>}
    </div>
  );
}
