"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { submitQuizAction, type QuizResult } from "@/app/(app)/academy/actions";

type Q = { q: string; choices: string[] };

/** A lesson quiz or course final exam. Answers are graded on the server. */
export function QuizRunner({ target, questions, pass, next, courseHref }: { target: { lessonId?: string; courseId?: string }; questions: Q[]; pass: number; next?: { href: string; label: string } | null; courseHref: string }) {
  const [picks, setPicks] = useState<number[]>(() => questions.map(() => -1));
  const [res, setRes] = useState<QuizResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const ready = picks.every((p) => p >= 0);

  const submit = () => start(async () => {
    setErr("");
    const r = await submitQuizAction(target, picks);
    if ("error" in r) setErr(r.error); else { setRes(r); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });

  return (
    <div className="space-y-4">
      {res && (
        <div className={`rounded-2xl p-5 text-center ${res.passed ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"}`}>
          <p className="text-4xl" aria-hidden>{res.certified ? "🏅" : res.passed ? "🎉" : "💪"}</p>
          <p className="mt-1 text-2xl font-bold">{res.score}%</p>
          <p className="text-sm">{res.right} of {res.total} right · pass mark {res.pass}%</p>
          <p className="mt-2 font-semibold">{res.certified ? "You earned the certificate for this course!" : res.passed ? "Passed!" : "Not quite. Review the answers below and try again."}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {!res.passed && <button onClick={() => { setRes(null); setPicks(questions.map(() => -1)); }} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">Try again</button>}
            {res.passed && next && <Link href={next.href} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">{next.label} ›</Link>}
            {res.passed && <Link href={courseHref} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800">Back to the course</Link>}
          </div>
        </div>
      )}
      <ol className="space-y-3">
        {questions.map((q, i) => {
          const r = res?.results[i];
          return (
            <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-semibold text-slate-900">{i + 1}. {q.q}</p>
              <div className="mt-2 grid gap-2">
                {q.choices.map((c, j) => {
                  const picked = picks[i] === j;
                  const tone = r ? (j === r.answer ? "border-emerald-400 bg-emerald-50 text-emerald-900" : picked ? "border-rose-300 bg-rose-50 text-rose-900" : "border-slate-200 text-slate-500")
                    : picked ? "border-violet-500 bg-violet-50 text-violet-900 ring-1 ring-violet-500" : "border-slate-200 text-slate-800";
                  return (
                    <button key={j} type="button" disabled={!!res} onClick={() => setPicks((p) => p.map((x, k) => (k === i ? j : x)))}
                      className={`rounded-xl border px-3 py-3 text-left text-[15px] ${tone}`}>
                      {r && j === r.answer ? "✓ " : r && picked ? "✗ " : ""}{c}
                    </button>
                  );
                })}
              </div>
              {r?.explain && <p className="mt-2 text-sm text-slate-600">{r.explain}</p>}
            </li>
          );
        })}
      </ol>
      {!res && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10">
          {err && <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
          <button onClick={submit} disabled={!ready || busy} className="w-full rounded-xl bg-violet-700 py-3.5 text-lg font-semibold text-white shadow-lg disabled:opacity-50">
            {busy ? "Checking…" : ready ? "Check my answers" : `Answer all ${questions.length} questions (pass: ${pass}%)`}
          </button>
        </div>
      )}
    </div>
  );
}
