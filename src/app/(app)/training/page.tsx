import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tourFor, tourInfo } from "@/lib/tutorials";
import { canManageTraining } from "@/lib/tutorial-runs";
import { startTrainingForm } from "./actions";

const when = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

/** More › Training: start or replay the walkthrough for this person's role. */
export default async function TrainingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const t = tourInfo(tourFor(session.user.role.key, session.perms));
  const last = await db.tutorialRun.findFirst({ where: { userId: session.user.id }, orderBy: { updatedAt: "desc" } });
  const status = !last ? "Not taken yet"
    : last.status === "done" ? `Finished ${when(last.finishedAt ?? last.updatedAt)}`
    : last.status === "active" ? "In progress"
    : last.status === "assigned" ? "Assigned to you" : `Stopped early ${when(last.finishedAt ?? last.updatedAt)}`;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Training</h1>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-4xl" aria-hidden>🎓</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">{t.name}</h2>
        <p className="mt-1 text-slate-600">{t.blurb}</p>
        <p className="mt-1 text-sm text-slate-500">About {t.minutes} minutes · {status}</p>
        <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
          <li>👆 A spotlight shows the one button to tap. The next step comes once you do it.</li>
          <li>🧪 You practice on a practice customer. Nothing reaches a real customer, the pipelines or the reports, and it&apos;s removed when you finish.</li>
          <li>✕ You can leave at any time and start again here.</li>
        </ul>
        <form action={startTrainingForm} className="mt-5">
          <button className="w-full rounded-xl bg-violet-700 py-3.5 text-lg font-semibold text-white">{last?.status === "active" ? "Start over" : last ? "Take it again" : "Start training"}</button>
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
