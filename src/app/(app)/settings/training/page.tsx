import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { mergePermissions, type PermissionMap } from "@/lib/permissions";
import { tourFor, tourInfo } from "@/lib/tutorials";
import { canManageTraining } from "@/lib/tutorial-runs";
import { assignTrainingAction } from "@/app/(app)/training/actions";
import { lessonsFor, trackForRole, trackInfo } from "@/lib/training-library";

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const BADGE: Record<string, [string, string]> = {
  done: ["Finished", "bg-emerald-100 text-emerald-800"], active: ["In progress", "bg-sky-100 text-sky-800"],
  assigned: ["Assigned", "bg-amber-100 text-amber-800"], skipped: ["Stopped early", "bg-slate-200 text-slate-700"], none: ["Not taken", "bg-slate-100 text-slate-500"],
};

/** Settings › Training (Owner and Admin): who has finished their role's walkthrough, and assign it again. */
export default async function TrainingSettings({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageTraining(session.user.role.key)) redirect("/settings");
  const sp = await searchParams;
  const [users, runs, lessonsDone] = await Promise.all([
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, permissionOverrides: true, role: true } }),
    db.tutorialRun.findMany({ orderBy: { updatedAt: "desc" }, select: { userId: true, status: true, step: true, tour: true, startedAt: true, finishedAt: true, updatedAt: true } }),
    db.trainingLessonDone.findMany({ select: { userId: true, lesson: true } }),
  ]);
  // Training library progress: lessons done in their own role's tab.
  const doneBy = new Map<string, Set<string>>();
  for (const d of lessonsDone) { if (!doneBy.has(d.userId)) doneBy.set(d.userId, new Set()); doneBy.get(d.userId)!.add(d.lesson); }
  // "Train now" practice sales runs are counted on their own line, not as the role walkthrough.
  const walk = runs.filter((r) => r.tour !== "practice");
  const practiced = new Map<string, { n: number; last: Date }>();
  for (const r of runs) if (r.tour === "practice" && r.status === "done") {
    const p = practiced.get(r.userId), at = r.finishedAt ?? r.updatedAt;
    practiced.set(r.userId, { n: (p?.n ?? 0) + 1, last: p && p.last > at ? p.last : at });
  }
  const latest = new Map<string, (typeof runs)[number]>();
  for (const r of walk) if (!latest.has(r.userId)) latest.set(r.userId, r);
  const everDone = new Set(walk.filter((r) => r.status === "done").map((r) => r.userId));
  const rows = users.map((u) => {
    const tour = tourInfo(tourFor(u.role.key, mergePermissions(u.role.permissions as PermissionMap, u.permissionOverrides as PermissionMap | null)));
    const track = trackInfo(trackForRole(u.role.key)), lessons = lessonsFor(track.key), mine = doneBy.get(u.id);
    const lessonsDoneN = lessons.filter((l) => mine?.has(l.slug)).length;
    return { ...u, tour, run: latest.get(u.id) ?? null, done: everDone.has(u.id), library: { name: track.name, done: lessonsDoneN, total: lessons.length }, practice: practiced.get(u.id) ?? null, sales: track.key === "sales" };
  });
  const notDone = rows.filter((r) => !r.done && r.run?.status !== "assigned" && r.run?.status !== "active");
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Training</h1>
        <p className="text-sm text-slate-500">Each person gets a walkthrough for their role on their first sign-in, right after their onboarding paperwork. It runs on the real screens with a practice customer. Assign it again and it opens on their next screen. The 📚 line shows how many lessons of their role&apos;s training library they&apos;ve marked done (full Academy progress: Ryze Academy › Team progress).</p>
      </header>
      {sp.ok && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Finished", rows.filter((r) => r.done).length], ["In progress or assigned", rows.filter((r) => r.run && ["active", "assigned"].includes(r.run.status)).length], ["Not finished", notDone.length]].map(([l, n]) => (
          <div key={l} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-2xl font-bold text-slate-900">{n}</p><p className="text-sm text-slate-500">{l}</p></div>
        ))}
      </div>
      {notDone.length > 0 && (
        <form action={assignTrainingAction}>
          {notDone.map((r) => <input key={r.id} type="hidden" name="userId" value={r.id} />)}
          <button className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white sm:w-auto">Assign to the {notDone.length} who haven&apos;t finished</button>
        </form>
      )}
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {rows.map((r) => {
          const key = r.run?.status ?? "none";
          const [label, cls] = BADGE[r.done && key !== "active" && key !== "assigned" ? "done" : key] ?? BADGE.none;
          const detail = key === "active" ? `on step ${(r.run?.step ?? 0) + 1}${r.run?.startedAt ? ` · started ${when(r.run.startedAt)}` : ""}`
            : r.run?.finishedAt ? when(r.run.finishedAt) : r.run ? when(r.run.updatedAt) : "";
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{r.name}</p>
                <p className="truncate text-sm text-slate-500">{r.role.name} · {r.tour.name}</p>
                {(r.sales || r.practice) && <p className="truncate text-xs text-slate-500">🎯 Practice sales run: {r.practice ? <span className="font-medium text-emerald-700">finished {r.practice.n === 1 ? "once" : `${r.practice.n} times`}, last {when(r.practice.last)}</span> : "not yet"}</p>}
                <p className="truncate text-xs text-slate-500">📚 {r.library.name} lessons: <span className={r.library.done === r.library.total ? "font-medium text-emerald-700" : ""}>{r.library.done} of {r.library.total}</span></p>
              </div>
              <div className="text-right">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
                {detail && <p className="mt-0.5 text-xs text-slate-500">{detail}</p>}
              </div>
              <form action={assignTrainingAction}><input type="hidden" name="userId" value={r.id} />
                <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">{r.run ? "Assign again" : "Assign"}</button></form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
