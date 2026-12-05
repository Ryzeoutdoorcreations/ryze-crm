import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { WIDE, lessonBySlug, lessonsFor, nextLesson, trackInfo } from "@/lib/training-library";
import { markLessonAction } from "../actions";

/** **bold** inside lesson text. */
function rich(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <b key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</b> : part));
}

/** One lesson of the training library: numbered steps, each with a real screenshot. */
export default async function LessonPage({ params }: { params: Promise<{ lesson: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { lesson: slug } = await params;
  const l = lessonBySlug(slug);
  if (!l) notFound();
  const track = trackInfo(l.track);
  const list = lessonsFor(l.track);
  const n = list.indexOf(l) + 1;
  const next = nextLesson(l.slug);
  const done = await db.trainingLessonDone.findUnique({ where: { userId_lesson: { userId: session.user.id, lesson: l.slug } } });

  return (
    <article className="mx-auto max-w-3xl space-y-5 pb-6">
      <header>
        <Link href={`/training?track=${l.track}`} className="text-sm text-violet-700">‹ {track.emoji} {track.name} · lesson {n} of {list.length}</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900"><span aria-hidden>{l.emoji}</span> {l.title}</h1>
        <p className="text-slate-600">{l.summary}</p>
        <p className="mt-1 text-sm text-slate-500">About {l.minutes} min{l.who ? ` · for ${l.who}` : ""}{done ? " · ✓ done" : ""}</p>
      </header>

      <ol className="space-y-4">
        {l.steps.map((s, i) => (
          <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="flex items-center gap-2.5 text-lg font-semibold text-slate-900">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-bold text-violet-800">{i + 1}</span>{s.title}
            </h2>
            <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-slate-700">
              {s.body.split("\n\n").map((para, j) => <p key={j} className="whitespace-pre-line">{rich(para)}</p>)}
            </div>
            {s.shot && (
              <a href={`/training/${s.shot}.jpg`} target="_blank" rel="noreferrer" className="mt-3 block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/training/${s.shot}.jpg`} alt={`${s.title}: screenshot`} loading="lazy"
                  className={`rounded-xl border border-slate-200 bg-slate-50 shadow-sm ${WIDE.has(s.shot) ? "w-full" : "mx-auto w-full max-w-[300px]"}`} />
              </a>
            )}
          </li>
        ))}
      </ol>

      {!!l.tips?.length && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold text-amber-900">💡 Good to know</h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-900">{l.tips.map((t, i) => <li key={i}>{rich(t)}</li>)}</ul>
        </section>
      )}

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex gap-2">
          {l.open && <Link href={l.open.href} className="flex-1 rounded-xl border border-slate-300 px-3 py-3 text-center text-sm font-semibold text-slate-800">Try it: {l.open.label}</Link>}
          <form action={markLessonAction} className="flex-1">
            <input type="hidden" name="lesson" value={l.slug} />
            {done ? <>
              <input type="hidden" name="undo" value="1" />
              <button className="w-full rounded-xl bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-800">✓ Done · undo</button>
            </> : <>
              {next && <input type="hidden" name="next" value={next.slug} />}
              <button className="w-full rounded-xl bg-violet-700 px-3 py-3 text-sm font-semibold text-white">{next ? "Done · next lesson ›" : "Mark as done"}</button>
            </>}
          </form>
        </div>
        {done && next && <Link href={`/training/${next.slug}`} className="block text-center text-sm font-medium text-violet-700">Next: {next.title} ›</Link>}
      </div>
    </article>
  );
}
