import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SKILLS, type Skill } from "@/lib/academy";
import { ensureAcademy } from "@/lib/academy-seed";
import { audiencesForSession, canManageAcademy } from "@/lib/academy-server";
import { azDate } from "@/components/academy/ui";
import { startRoleplayAction } from "./actions";

/** Sales practice: pick an AI homeowner and run the appointment. */
export default async function RoleplayHome({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!audiencesForSession(s).includes("team")) redirect("/academy");
  await ensureAcademy();
  const sp = await searchParams;
  const [list, past] = await Promise.all([
    db.academyScenario.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    db.academyRoleplay.findMany({ where: { userId: s.user.id }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, focus: true, score: true, createdAt: true, endedAt: true, scenarioId: true } }),
  ]);
  const title = (id: string | null) => list.find((x) => x.id === id)?.title ?? "Practice customer";
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <header className="rounded-3xl bg-gradient-to-br from-violet-700 to-fuchsia-600 p-5 text-white sm:p-7">
        <span className="text-4xl" aria-hidden>🎭</span>
        <h1 className="mt-1 text-2xl font-bold">Sales practice</h1>
        <p className="mt-1 text-violet-100">Pick a homeowner and run the appointment like it&apos;s real: discovery, presenting, objections, negotiating and closing. When you&apos;re done, tap <b>End &amp; get coached</b> for your scorecard.</p>
      </header>
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {list.map((x) => (
          <li key={x.id}>
            <form action={startRoleplayAction} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4">
              <input type="hidden" name="scenarioId" value={x.id} />
              <div className="flex items-center justify-between text-xs"><span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{SKILLS[x.focus as Skill] ?? x.focus}</span>
                <span className="text-slate-500">{["", "Easy", "Normal", "Tough"][x.difficulty]} {"●".repeat(x.difficulty)}{"○".repeat(3 - x.difficulty)}</span></div>
              <p className="mt-2 flex-1 font-semibold text-slate-900">{x.title}</p>
              <button className="mt-3 rounded-xl bg-violet-700 py-2.5 font-semibold text-white">Knock on the door</button>
            </form>
          </li>
        ))}
      </ul>
      {!list.length && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">No practice customers yet.{canManageAcademy(s.user.role.key) && <> <Link href="/academy/manage/scenarios" className="font-semibold text-violet-700">Add one ›</Link></>}</p>}
      {past.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Your recent practice</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {past.map((p) => <li key={p.id}><Link href={`/academy/roleplay/${p.id}`} className="flex justify-between gap-2 px-4 py-2.5"><span className="truncate">{title(p.scenarioId)}</span><span className="shrink-0 text-slate-500">{azDate(p.createdAt)} · {p.endedAt ? (p.score != null ? `${p.score}/100` : "ended") : "in progress"}</span></Link></li>)}
          </ul>
        </section>
      )}
      {canManageAcademy(s.user.role.key) && <Link href="/academy/manage/scenarios" className="block text-center text-sm font-semibold text-violet-700">Edit practice customers ›</Link>}
    </div>
  );
}
