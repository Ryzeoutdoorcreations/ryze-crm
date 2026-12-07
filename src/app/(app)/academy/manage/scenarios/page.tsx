import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SKILLS } from "@/lib/academy";
import { canManageAcademy } from "@/lib/academy-server";
import { saveScenarioAction } from "../../actions";

const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";

/** Owner/Admin: the AI homeowners reps practice with. */
export default async function Scenarios({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const sp = await searchParams;
  const [list, steps] = await Promise.all([
    db.academyScenario.findMany({ orderBy: [{ active: "desc" }, { order: "asc" }, { createdAt: "asc" }] }),
    db.academyCourse.findMany({ where: { status: "published", category: { slug: "sales" } }, orderBy: { order: "asc" }, select: { id: true, title: true } }),
  ]);
  const stepName = (id: string | null) => steps.find((c) => c.id === id)?.title;
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy/manage" className="text-sm text-violet-700">‹ Manage courses</Link>
      <h1 className="text-2xl font-bold text-slate-900">🎭 Roleplay scenarios</h1>
      <p className="text-slate-600">The AI plays these homeowners. Describe who they are, what they want, and what they&apos;ll push back on. The AI also reads the approved Academy lessons, so it won&apos;t invent Ryze facts.</p>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      {[...list, null].map((x) => (
        <details key={x?.id ?? "new"} className="rounded-2xl border border-slate-200 bg-white p-4" open={!x && !list.length}>
          <summary className="cursor-pointer font-semibold text-slate-900">{x ? `${x.title}${x.active ? "" : " (off)"}` : "+ New scenario"}{x && stepName(x.courseId) && <span className="ml-2 text-xs font-normal text-slate-500">{stepName(x.courseId)}</span>}</summary>
          <form action={saveScenarioAction} className="mt-3 space-y-2 text-sm">
            {x && <input type="hidden" name="id" value={x.id} />}
            <input name="title" defaultValue={x?.title} placeholder="Short title, like: Price shopper with 3 quotes" className={field} />
            <textarea name="persona" defaultValue={x?.persona} rows={6} placeholder="Who they are, their yard, what they want, their worries and objections, how they talk" className={field} />
            <div className="grid grid-cols-2 gap-2">
              <label>Skill<select name="focus" defaultValue={x?.focus ?? "full"} className={field}>{Object.entries(SKILLS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Difficulty<select name="difficulty" defaultValue={String(x?.difficulty ?? 2)} className={field}><option value="1">Easy</option><option value="2">Normal</option><option value="3">Tough</option></select></label>
            </div>
            {x?.kind !== "simulation" && <label className="block">Sales step (Roleplay Center group)<select name="courseId" defaultValue={x?.courseId ?? ""} className={field}><option value="">None (practice customer only)</option>{steps.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
            <textarea name="objective" defaultValue={x?.objective} rows={2} placeholder={x?.kind === "simulation" ? "Public brief (shown to the trainee)" : "Objective (what the rep is training)"} className={field} />
            <textarea name="expected" defaultValue={x?.expected} rows={2} placeholder={x?.kind === "simulation" ? "Expected execution (instructor only)" : "Expected behavior (what good looks like)"} className={field} />
            <textarea name="wordTrack" defaultValue={x?.wordTrack} rows={2} placeholder="Recommended response (optional)" className={field} />
            <textarea name="criteria" defaultValue={x?.criteria} rows={4} placeholder={"Evaluation criteria, one per line"} className={field} />
            <textarea name="mistakes" defaultValue={x?.mistakes} rows={4} placeholder={"Mistakes to avoid, one per line"} className={field} />
            {x?.kind === "simulation" && (
              <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">Onyx simulation ({x.key})</p>
                <div className="grid grid-cols-3 gap-2">
                  <input name="level" defaultValue={x.level} placeholder="Level" className={field} aria-label="Level" />
                  <input name="style" defaultValue={x.style} placeholder="Style" className={field} aria-label="Communication style" />
                  <input name="investment" type="number" defaultValue={x.investment ?? ""} placeholder="Project $" className={field} aria-label="Simulated project investment" />
                </div>
                <textarea name="opening" defaultValue={x.opening} rows={2} placeholder="Homeowner opening (shown to the trainee)" className={field} />
                <textarea name="hidden" defaultValue={x.hidden} rows={3} placeholder="Hidden homeowner facts (never shown to the trainee)" className={field} />
                <textarea name="outcome" defaultValue={x.outcome} rows={2} placeholder="Possible outcome (instructor only)" className={field} />
                <label className="flex items-center gap-2"><input type="checkbox" name="inHome" defaultChecked={x.inHome} className="h-5 w-5" /> In-home appointment (mandatory MOD call applies when unsold)</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="stage" defaultChecked={x.stage} className="h-5 w-5" /> Stage exercise (no sale or MOD call required)</label>
                <div className="grid grid-cols-2 gap-2">
                  <label>Scorecard<select name="rubric" defaultValue={x.rubric} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"><option value="onyx">Onyx 8-criterion rubric</option><option value="assumptive">Assumptive selling scorecard</option></select></label>
                  <label>Trainee turn limit<input name="turnLimit" type="number" min={0} max={60} defaultValue={x.turnLimit ?? ""} placeholder="none" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                </div>
              </div>
            )}
            <label className="flex items-center gap-2"><input type="checkbox" name="aiEnabled" defaultChecked={x?.aiEnabled ?? true} className="h-5 w-5" /> Reps can practice it with the AI homeowner</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={x?.active ?? true} className="h-5 w-5" /> Show to reps</label>
            <button className="w-full rounded-xl bg-violet-700 py-2.5 font-semibold text-white">Save</button>
          </form>
        </details>
      ))}
    </div>
  );
}
