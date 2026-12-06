import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SKILLS, type Skill } from "@/lib/academy";
import { teamRolesFor } from "@/lib/academy-server";
import type { Feedback, Turn } from "@/lib/academy-roleplay";
import { RoleplayChat } from "@/components/academy/roleplay-chat";

/** One practice appointment: the chat, then the coach's scorecard. Managers can review their people's. */
export default async function RoleplayPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const r = await db.academyRoleplay.findUnique({ where: { id } });
  if (!r) notFound();
  if (r.userId !== s.user.id) {
    const u = await db.user.findUnique({ where: { id: r.userId }, select: { role: { select: { key: true } } } });
    const roles = teamRolesFor(s.user.role.key);
    if (!(roles === null || (u && roles.includes(u.role.key)))) notFound();
  }
  const sc = r.scenarioId ? await db.academyScenario.findUnique({ where: { id: r.scenarioId }, select: { title: true } }) : null;
  const fb = r.feedback as Feedback | null;
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy/roleplay" className="text-sm text-violet-700">‹ Sales practice</Link>
      <header><h1 className="text-xl font-bold text-slate-900">🎭 {sc?.title ?? "Practice customer"}</h1><p className="text-sm text-slate-500">Focus: {SKILLS[r.focus as Skill] ?? r.focus}</p></header>
      {r.endedAt && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          {r.score != null ? <>
            <div className="flex items-center gap-4"><span className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-violet-700 text-2xl font-bold text-white">{r.score}</span><p className="text-slate-700">{fb?.summary}</p></div>
            {fb?.skills && <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{Object.entries(fb.skills).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-slate-50 p-2 text-center"><span className="block text-xs text-slate-500">{SKILLS[k as Skill] ?? k}</span><span className="text-sm">{v ? <>{"★".repeat(v)}<span className="text-slate-300">{"★".repeat(5 - v)}</span></> : <span className="text-slate-400">didn&apos;t come up</span>}</span></div>
            ))}</div>}
            {!!fb?.strengths.length && <div><h2 className="font-semibold text-emerald-800">What went well</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{fb.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {!!fb?.improve.length && <div><h2 className="font-semibold text-amber-800">Work on</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{fb.improve.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {!!fb?.tryInstead.length && <div><h2 className="font-semibold text-slate-900">Try saying it this way</h2><ul className="mt-1 space-y-2 text-sm">{fb.tryInstead.map((x, i) => <li key={i} className="rounded-xl bg-slate-50 p-3"><span className="block text-slate-500 line-through">{x.you}</span><span className="block text-slate-900">→ {x.try}</span></li>)}</ul></div>}
          </> : <p className="text-sm text-slate-600">This practice ended before there was enough to score.</p>}
          <Link href="/academy/roleplay" className="block rounded-xl bg-violet-700 py-3 text-center font-semibold text-white">Practice again</Link>
        </section>
      )}
      <RoleplayChat id={r.id} initial={r.messages as Turn[]} ended={!!r.endedAt} mine={r.userId === s.user.id} />
    </div>
  );
}
