import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ensureAcademy } from "@/lib/academy-seed";
import { canSeeTeam, teamReport, teamUsers } from "@/lib/academy-server";
import { Bar, azDate } from "@/components/academy/ui";
import { db } from "@/lib/db";
import { programTeamReport } from "@/lib/academy-program";

/** Managers: completion, scores, overdue training and certificates for their people. */
export default async function TeamPage({ searchParams }: { searchParams: Promise<{ role?: string; sort?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeTeam(s.user.role.key)) redirect("/academy");
  await ensureAcademy();
  const sp = await searchParams;
  const users = await teamUsers(s);
  const all = await teamReport(users);
  const roles = [...new Map(all.map((r) => [r.roleKey, r.role])).entries()];
  const rows = all.filter((r) => !sp.role || r.roleKey === sp.role)
    .sort(sp.sort === "name" ? (a, b) => a.name.localeCompare(b.name) : sp.sort === "score" ? (a, b) => (a.avgScore ?? -1) - (b.avgScore ?? -1) : (a, b) => b.overdue - a.overdue || a.pct - b.pct);
  const withWork = rows.filter((r) => r.assigned);
  const pct = withWork.length ? Math.round(withWork.reduce((n, r) => n + r.pct, 0) / withWork.length) : 0;
  const scored = rows.filter((r) => r.avgScore != null);
  const avg = scored.length ? Math.round(scored.reduce((n, r) => n + (r.avgScore ?? 0), 0) / scored.length) : null;
  const overduePeople = rows.filter((r) => r.overdue).length;
  const certs = rows.reduce((n, r) => n + r.certificates, 0);
  // Training programs (Ryze 10-Step Sales Process): people assigned to it or who started it.
  const programs = await db.academyProgram.findMany({ orderBy: { createdAt: "asc" } });
  const programViews = await Promise.all(programs.map(async (pg) => {
    const assigns = await db.academyAssignment.findMany({ where: { course: { categoryId: pg.categoryId, status: "published" } }, select: { roleKey: true, userId: true } });
    const rep = await programTeamReport(pg, rows.map((r) => r.id));
    const people = rows.filter((r) => assigns.some((a) => a.userId === r.id || a.roleKey === r.roleKey) || rep.get(r.id)?.started).map((r) => ({ r, p: rep.get(r.id)! }))
      .sort((a, b) => Number(b.p.weak.length > 0) - Number(a.p.weak.length > 0) || a.p.pct - b.p.pct);
    return { pg, people };
  }));
  const q = (p: Record<string, string | undefined>) => `/academy/team?${new URLSearchParams(Object.entries({ role: sp.role, sort: sp.sort, ...p }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <h1 className="text-2xl font-bold text-slate-900">📊 Team progress</h1>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat n={`${pct}%`} label="assigned training done" />
        <Stat n={avg != null ? `${avg}%` : "–"} label="average quiz score" />
        <Stat n={String(overduePeople)} label="people with overdue training" warn={overduePeople > 0} />
        <Stat n={String(certs)} label="certificates earned" />
      </div>
      <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Link href={q({ role: undefined })} className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${!sp.role ? "bg-violet-700 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>Everyone ({all.length})</Link>
        {roles.map(([k, name]) => <Link key={k} href={q({ role: k })} className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${sp.role === k ? "bg-violet-700 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{name} ({all.filter((r) => r.roleKey === k).length})</Link>)}
      </nav>
      <div className="flex gap-3 text-sm text-slate-500">Sort:
        {[["", "Needs attention"], ["name", "Name"], ["score", "Lowest score"]].map(([k, l]) => <Link key={k} href={q({ sort: k || undefined })} className={(sp.sort ?? "") === k ? "font-semibold text-violet-700" : ""}>{l}</Link>)}
      </div>
      {programViews.filter((v) => v.people.length).map(({ pg, people }) => {
        const avgPct = Math.round(people.reduce((n, x) => n + x.p.pct, 0) / people.length);
        const ft = people.filter((x) => x.p.firstTryPct != null);
        const coach = people.filter((x) => x.p.weak.length).length;
        return (
          <section key={pg.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-900">{pg.key === "asm" ? "🏆" : "🤝"} {pg.title}</h2>
              <p className="text-sm text-slate-500">{avgPct}% average completion · {ft.length ? `${Math.round(ft.reduce((n, x) => n + (x.p.firstTryPct ?? 0), 0) / ft.length)}% right first try` : "no checks answered yet"} · {people.filter((x) => x.p.cert).length} certified · {coach} need coaching</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {people.map(({ r, p }) => (
                <li key={r.id}><Link href={`/academy/team/${r.id}#program-${pg.key}`} className="block px-4 py-3 active:bg-slate-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{r.name}</span><span className="text-xs text-slate-500">{r.role}{p.lastActive ? ` · active ${azDate(p.lastActive)}` : " · not started"}</span></span>
                    <span className="flex shrink-0 flex-wrap justify-end gap-1.5 text-xs">
                      {p.cert ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">🏆 Certified {azDate(p.cert)}</span> : null}
                      {p.weak.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">Needs coaching</span>}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2"><div className="flex-1"><Bar pct={p.pct} /></div><span className="w-12 text-right text-xs text-slate-500">{p.pct}%</span></div>
                  <p className="mt-1 text-xs text-slate-500">{p.done}/{p.lessons} lessons · {p.firstTryPct != null ? `${p.firstTryPct}% first try` : "no checks yet"} · {p.failed} failed {p.failed === 1 ? "attempt" : "attempts"} {p.sim ? ` · 🤖 ${p.sim.passed}/${p.sim.total} simulations passed${p.sim.avg != null ? ` (avg ${p.sim.avg})` : ""}` : ` · 🎭 ${p.practiced}/${p.scenarios} roleplays · final ${p.finalPassed ? `passed ${p.finalBest}%` : p.finalBest != null ? `best ${p.finalBest}%` : "not taken"}`} · sign-off {p.signoff ? "✓" : "–"}</p>
                  {p.weak.length > 0 && <p className="mt-1 text-xs font-medium text-amber-800">Weak: {p.weak.map((w) => w.title).join(", ")}</p>}
                </Link></li>
              ))}
            </ul>
          </section>
        );
      })}
      <h2 className="pt-1 text-lg font-semibold text-slate-900">All assigned training</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/academy/team/${r.id}`} className="block px-4 py-3 active:bg-slate-50">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{r.name}</span><span className="text-xs text-slate-500">{r.role}{r.lastActive ? ` · active ${azDate(r.lastActive)}` : " · not started"}</span></span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1.5 text-xs">
                  {r.overdue > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">{r.overdue} overdue</span>}
                  {r.avgScore != null && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{r.avgScore}% avg</span>}
                  {r.certificates > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">🏅 {r.certificates}</span>}
                </span>
              </div>
              {r.assigned ? <div className="mt-2 flex items-center gap-2"><div className="flex-1"><Bar pct={r.pct} tone={r.overdue ? "bg-rose-500" : "bg-emerald-500"} /></div><span className="w-24 text-right text-xs text-slate-500">{r.certified}/{r.assigned} courses · {r.pct}%</span></div>
                : <p className="mt-1 text-xs text-slate-400">No courses assigned</p>}
            </Link>
          </li>
        ))}
        {!rows.length && <li className="px-4 py-5 text-sm text-slate-500">Nobody here yet.</li>}
      </ul>
    </div>
  );
}

function Stat({ n, label, warn }: { n: string; label: string; warn?: boolean }) {
  return <div className={`rounded-2xl border p-4 ${warn ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}><span className={`block text-2xl font-bold ${warn ? "text-rose-800" : "text-slate-900"}`}>{n}</span><span className="text-xs text-slate-500">{label}</span></div>;
}
