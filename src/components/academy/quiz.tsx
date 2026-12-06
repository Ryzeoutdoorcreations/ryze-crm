"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { submitQuizAction, type QuizResult } from "@/app/(app)/academy/actions";

/** A question with its choices already shuffled on the server; `i` is the choice's original number (what gets graded). */
export type QuizQ = { q: string; choices: { text: string; i: number }[] };

/**
 * A lesson knowledge check or a course final exam. Answers are graded on the server.
 * Right answers lock in; missed ones can be tried again without the answer being shown first.
 * A single-question lesson check shows as "Knowledge check" with feedback right under the question.
 */
export function QuizRunner({ target, questions, pass, next, courseHref, passedBefore, drawn, doneText = "You completed this course!", backLabel = "Back to the course" }: {
  target: { lessonId?: string; courseId?: string; programId?: string }; questions: QuizQ[]; pass: number; next?: { href: string; label: string } | null; courseHref: string; passedBefore?: boolean;
  /** Drawn test (final assessment from lesson checks): the lesson each question came from. A fail means a new test, not a retry. */
  drawn?: string[]; doneText?: string; backLabel?: string;
}) {
  const [picks, setPicks] = useState<number[]>(() => questions.map(() => -1));
  const [locked, setLocked] = useState<Set<number>>(() => new Set());
  const [res, setRes] = useState<QuizResult | null>(null);
  const [tries, setTries] = useState(0);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const single = questions.length === 1 && !!target.lessonId;
  const ready = picks.every((p) => p >= 0);

  const submit = () => start(async () => {
    setErr("");
    const r = await submitQuizAction(drawn ? { ...target, lessonIds: drawn } : target, picks);
    if ("error" in r) { setErr(r.error); return; }
    setRes(r); setTries((t) => t + 1);
    setLocked(new Set(r.results.flatMap((x, i) => (x.correct ? [i] : []))));
    if (!single) window.scrollTo({ top: 0, behavior: "smooth" });
  });
  const retry = () => { if (!res) return; setPicks((p) => p.map((x, i) => (res.results[i].correct ? x : -1))); setRes(null); };

  const missed = res ? res.results.filter((x) => !x.correct).length : 0;
  const nextBtn = res?.passed && next ? <Link href={next.href} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">{next.label} ›</Link> : null;
  const backBtn = res?.passed ? <Link href={courseHref} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800">{backLabel}</Link> : null;

  return (
    <div className="space-y-4">
      {res && !single && (
        <div className={`rounded-2xl p-5 text-center ${res.passed ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"}`}>
          <p className="text-4xl" aria-hidden>{res.certified ? "🏅" : res.passed ? "🎉" : "💪"}</p>
          <p className="mt-1 text-2xl font-bold">{res.score}%</p>
          <p className="text-sm">{res.right} of {res.total} right · {target.lessonId ? "every answer must be right" : `pass mark ${res.pass}%`}</p>
          <p className="mt-2 font-semibold">{res.certified ? doneText : res.passed ? "Passed!" : drawn ? `Not passed yet. ${missed} missed. Review the lessons, then take a new test (new questions each time).` : `${missed} to fix. Your right answers are saved, try the others again.`}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {!res.passed && drawn && <button onClick={() => window.location.reload()} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">Take a new test</button>}
            {!res.passed && drawn && <Link href={courseHref} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800">{backLabel}</Link>}
            {!res.passed && !drawn && <button onClick={retry} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">Try the missed {missed === 1 ? "one" : "ones"} again</button>}
            {nextBtn}{backBtn}
          </div>
        </div>
      )}
      <ol className="space-y-3">
        {questions.map((q, i) => {
          const r = res?.results[i];
          const isLocked = locked.has(i);
          return (
            <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-semibold text-slate-900">{single ? "" : `${i + 1}. `}{q.q}</p>
              <div className="mt-2 grid gap-2">
                {q.choices.map((c) => {
                  const picked = picks[i] === c.i;
                  const shownRight = r ? r.answer === c.i : isLocked && picked;
                  const tone = shownRight ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                    : r && picked ? "border-rose-300 bg-rose-50 text-rose-900"
                    : r || isLocked ? "border-slate-200 text-slate-500"
                    : picked ? "border-violet-500 bg-violet-50 text-violet-900 ring-1 ring-violet-500" : "border-slate-200 text-slate-800";
                  return (
                    <button key={c.i} type="button" disabled={!!res || isLocked} onClick={() => setPicks((p) => p.map((x, k) => (k === i ? c.i : x)))}
                      className={`rounded-xl border px-3 py-3 text-left text-[15px] ${tone}`}>
                      {shownRight ? "✓ " : r && picked ? "✗ " : ""}{c.text}
                    </button>
                  );
                })}
              </div>
              {r && !r.correct && r.answer === null && <p className="mt-2 text-sm font-medium text-rose-700">{drawn ? "Missed." : `Not quite. ${single ? "Re-read the lesson and try again." : "Try this one again."}`}</p>}
              {r?.correct && <p className="mt-2 text-sm font-semibold text-emerald-700">Correct!</p>}
              {r?.explain && <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{r.explain}</p>}
              {single && res && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {!res.passed && <button onClick={retry} className="rounded-xl bg-violet-700 px-4 py-2.5 font-semibold text-white">Try again</button>}
                  {res.passed && res.certified && <p className="w-full rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">🏅 You completed this course!</p>}
                  {nextBtn}{res.passed && !next && backBtn}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!res && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10">
          {err && <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
          <button onClick={submit} disabled={!ready || busy} className="w-full rounded-xl bg-violet-700 py-3.5 text-lg font-semibold text-white shadow-lg disabled:opacity-50">
            {busy ? "Checking…" : single ? (ready ? (tries ? "Check again" : passedBefore ? "Check my answer again" : "Check my answer") : "Pick an answer")
              : ready ? "Check my answers" : `Answer all ${questions.length} questions${target.lessonId ? "" : ` (pass: ${pass}%)`}`}
          </button>
        </div>
      )}
    </div>
  );
}
