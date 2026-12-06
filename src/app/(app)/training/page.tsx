import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tourFor, tourInfo } from "@/lib/tutorials";
import { canManageTraining } from "@/lib/tutorial-runs";
import { TRACKS, lessonsFor, trackForRole, trackInfo } from "@/lib/training-library";
import { can } from "@/lib/permissions";
import { startPracticeForm, startTrainingForm } from "./actions";

const when = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

/**
 * More › Training: the training library (step-by-step lessons with screenshots, a tab per role; David 2026-12-05)
 * plus the guided walkthrough for this person's role. Everyone can open every tab; they land on their own.
 */
export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ track?: string; practiced?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const sp = await searchParams;
  const mine = trackForRole(session.user.role.key);
  const track = trackInfo(sp.track ?? mine);
  const lessons = lessonsFor(track.key);
  const t = tourInfo(tourFor(session.user.role.key, session.perms));
  const [last, lastPractice, done] = await Promise.all([
    db.tutorialRun.findFirst({ where: { userId: session.user.id, tour: { not: "practice" } }, orderBy: { updatedAt: "desc" } }),
    db.tutorialRun.findFirst({ where: { userId: session.user.id, tour: "practice" }, orderBy: { updatedAt: "desc" } }),
    db.trainingLessonDone.findMany({ where: { userId: session.user.id }, select: { lesson: true } }),
  ]);
  const doneSet = new Set(done.map((d) => d.lesson));
  const doneHere = lessons.filter((l) => doneSet.has(l.slug)).length;
  const firstOpen = lessons.find((l) => !doneSet.has(l.slug));
  const status = !last ? "Not taken yet"
    : last.status === "done" ? `Finished ${when(last.finishedAt ?? last.updatedAt)}`
    : last.status === "active" ? "In progress"
    : last.status === "assigned" ? "Assigned to you" : `Stopped early ${when(last.finishedAt ?? last.updatedAt)}`;
  const pct = lessons.length ? Math.round((doneHere / lessons.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Training</h1>
        <p className="text-slate-600">Step-by-step lessons with pictures of the real screens. Go in order, or jump to what you need.</p>
      </header>

      <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Training by role">
        {TRACKS.map((tr) => (
          <Link key={tr.key} href={`/training?track=${tr.key}`} scroll={false}
            className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold ${tr.key === track.key ? "bg-violet-700 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>
            {tr.emoji} {tr.name}{tr.key === mine ? <span className={`ml-1.5 text-xs font-normal ${tr.key === track.key ? "text-violet-200" : "text-slate-500"}`}>· you</span> : null}
          </Link>
        ))}
      </nav>

      {sp.practiced && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">🎉 Practice run finished. The practice customer, quote and contract are deleted. Run it again any time.</p>}

      {track.key === "sales" && can(session.perms, "quotes", "create") && (
        <section data-tour="train-now" className="rounded-2xl bg-gradient-to-br from-violet-700 to-fuchsia-700 p-5 text-white shadow-sm">
          <p className="text-3xl" aria-hidden>🎯</p>
          <h2 className="mt-1 text-xl font-bold">Train now: a whole sale, hands-on</h2>
          <p className="mt-1 text-[15px] text-violet-100">{tourInfo("practice").blurb} RyzeOS makes the practice customer for you and walks you through every screen.</p>
          <p className="mt-2 text-sm text-violet-200">About {tourInfo("practice").minutes} minutes{lastPractice?.status === "done" ? ` · Last finished ${when(lastPractice.finishedAt ?? lastPractice.updatedAt)}` : ""} · No card is charged, nobody gets a text or email, and nothing shows in reports or commissions. The practice customer is deleted when you finish.</p>
          <form action={startPracticeForm} className="mt-4">
            <button className="w-full rounded-xl bg-white py-3.5 text-lg font-semibold text-violet-800">{lastPractice?.status === "active" ? "Start over" : "Train now"}</button>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-900">{track.emoji} {track.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{track.blurb}</p>
          </div>
          <p className="shrink-0 text-right text-sm text-slate-500"><span className="block text-2xl font-bold text-slate-900">{doneHere}/{lessons.length}</span>done</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
        {firstOpen && (
          <Link href={`/training/${firstOpen.slug}`} className="mt-4 block rounded-xl bg-violet-700 py-3.5 text-center text-lg font-semibold text-white">
            {doneHere ? "Next up" : "Start with"}: {firstOpen.title} ›
          </Link>
        )}
      </section>

      <ol className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {lessons.map((l, i) => {
          const ok = doneSet.has(l.slug);
          return (
            <li key={l.slug}>
              <Link href={`/training/${l.slug}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{ok ? "✓" : i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900"><span aria-hidden>{l.emoji}</span> {l.title}
                    {l.who && <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-xs font-medium text-amber-800">{l.who}</span>}</span>
                  <span className="block truncate text-sm text-slate-500">{l.summary}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-400">{l.minutes} min ›</span>
              </Link>
            </li>
          );
        })}
      </ol>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <p className="text-3xl" aria-hidden>🎓</p>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">Hands-on walkthrough: {t.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{t.blurb} A spotlight shows the one button to tap, on a practice customer that&apos;s removed when you finish.</p>
            <p className="mt-1 text-sm text-slate-500">About {t.minutes} minutes · {status}</p>
          </div>
        </div>
        <form action={startTrainingForm} className="mt-4">
          <button className="w-full rounded-xl border border-violet-300 py-3 font-semibold text-violet-800">{last?.status === "active" ? "Start over" : last ? "Take it again" : "Start the walkthrough"}</button>
        </form>
      </section>

      {canManageTraining(session.user.role.key) && (
        <Link href="/settings/training" className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900">
          <span><span className="font-semibold">Your team&apos;s training</span> <span className="text-sm text-slate-500">who finished, assign it again</span></span><span aria-hidden>›</span>
        </Link>
      )}
    </div>
  );
}
