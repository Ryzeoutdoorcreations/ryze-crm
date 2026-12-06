import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ensureAcademy } from "@/lib/academy-seed";
import { canSeeTeam, teamReport, teamUsers } from "@/lib/academy-server";
import { Bar, azDate } from "@/components/academy/ui";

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
